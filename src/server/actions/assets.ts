"use server"

import "server-only"
import { DeleteObjectCommand, HeadObjectCommand, NotFound, type S3Client } from "@aws-sdk/client-s3"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { ADMIN_ASSETS_PATH } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import { prisma } from "@/lib/prisma"
import { buildAssetKey, isHardcodedAssetKey, isOverwritableAssetKey } from "@/lib/asset-keys"
import { mimeOf } from "@/lib/file-types"
import { assetUploadSchema } from "@/lib/schemas/asset"
import { createActionLogger } from "@/lib/server-utils"
import { putAsset, resolveBucket } from "@/server/assets/buckets"
import { validateAssetPath } from "@/server/assets/serve-asset"
import { checkDeposit, depositSizeError } from "@/server/file-proof"
import {
  ACTIVITY_REPORT_DOCUMENT_USAGE_LABEL,
  COMPANY_LOGO_FIELD,
  CONTRACT_DOCUMENT_USAGE_LABEL,
  DELIVERABLE_USAGE_LABEL,
  PROJECT_ASSET_REFERENCES,
} from "@/server/queries/assets"

import { deleteEntity } from "./_support/shared"
import { type AssetDeleteState, type AssetFormState } from "./assets.types"

async function keyExists(client: S3Client, bucket: string, key: string): Promise<boolean> {
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
    return true
  } catch (err) {
    if (err instanceof NotFound) return false
    throw err
  }
}

export async function uploadAsset(
  _prevState: AssetFormState,
  formData: FormData,
): Promise<AssetFormState> {
  await getCurrentUser()

  return createActionLogger("uploadAsset", async ({ log }) => {
    const result = assetUploadSchema.safeParse({
      folder: formData.get("folder") ?? "",
      slug: formData.get("slug") ?? "",
      filename: formData.get("filename") ?? "",
    })
    if (!result.success) {
      return {
        ok: false,
        errors: z.flattenError(result.error).fieldErrors,
        message: null,
      }
    }

    const file = formData.get("file")
    if (!(file instanceof File)) return { ok: false, errors: {}, message: "file_empty" }
    const sizeError = depositSizeError(file.size)
    if (sizeError !== null) return { ok: false, errors: {}, message: sizeError.code }

    const key = buildAssetKey(result.data)

    // La clé doit franchir la même validation que la lecture : écrire un objet
    // que la route refuserait de servir le rendrait inaccessible tout en occupant de l'espace.
    const validation = validateAssetPath(key.split("/"))
    if (!validation.ok) {
      return { ok: false, errors: { filename: [validation.error] }, message: null }
    }

    const { client, bucket } = resolveBucket(key)

    try {
      // Un fichier remplacé sous le même nom resterait un an dans le cache des visiteurs : seules
      // les clés servies sans ce cache (fixes, logos d'entreprise) s'écrasent.
      // Avant la lecture du fichier : un nom déjà pris ne coûte pas la preuve de ses octets.
      if (!isOverwritableAssetKey(key) && (await keyExists(client, bucket, key))) {
        return { ok: false, errors: {}, message: "file_exists" }
      }

      const deposit = await checkDeposit(
        { size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()) },
        validation.extension,
      )
      if (!deposit.ok) return { ok: false, errors: {}, message: deposit.error.code }

      await putAsset(key, deposit.value, mimeOf(validation.extension))
      revalidatePath(ADMIN_ASSETS_PATH)
      log.info({ event: "asset:uploaded", key, size: file.size })
      return { ok: true, errors: {}, message: null }
    } catch (err) {
      log.error({ err, event: "asset:upload_failed", key })
      return { ok: false, errors: {}, message: "unknown_error" }
    }
  })
}

export async function deleteAsset(rawKey: string): Promise<AssetDeleteState> {
  await getCurrentUser()

  // Une Server Action exportée reste un endpoint HTTP : ce refus doit précéder toute
  // consultation de la base et tout appel R2, pas seulement le bouton qui l'invoque.
  if (isHardcodedAssetKey(rawKey)) {
    return { ok: false, message: "asset_hardcoded" }
  }

  const validation = validateAssetPath(rawKey.split("/"))
  if (!validation.ok) {
    return { ok: false, message: "invalid_path" }
  }

  const key = validation.joined

  const { client, bucket } = resolveBucket(key)

  return deleteEntity<AssetDeleteState>({
    actionName: "deleteAsset",
    events: { success: "asset:deleted", failure: "asset:delete_failed" },
    successLogFields: { key },
    errorLogFields: { key },
    precondition: async () => {
      const [projects, companies, contractDocument, activityReportDocument, deliverable] =
        await Promise.all([
          prisma.project.findMany({
            where: { OR: PROJECT_ASSET_REFERENCES.map((ref) => ref.whereCondition(key)) },
            select: { slug: true },
          }),
          prisma.company.findMany({ where: { [COMPANY_LOGO_FIELD]: key }, select: { slug: true } }),
          prisma.contractDocument.findFirst({ where: { fileKey: key }, select: { id: true } }),
          prisma.activityReportDocument.findFirst({
            where: { fileKey: key },
            select: { id: true },
          }),
          prisma.workstreamDeliverable.findFirst({ where: { fileKey: key }, select: { id: true } }),
        ])

      const usedBy = [
        ...projects.map((p) => p.slug),
        ...companies.map((c) => c.slug),
        ...(contractDocument ? [CONTRACT_DOCUMENT_USAGE_LABEL] : []),
        ...(activityReportDocument ? [ACTIVITY_REPORT_DOCUMENT_USAGE_LABEL] : []),
        ...(deliverable ? [DELIVERABLE_USAGE_LABEL] : []),
      ]
      return usedBy.length > 0 ? { ok: false, message: "asset_in_use", usedBy } : null
    },
    // La suppression R2 est idempotente et ne lève jamais de P2025 : l'état est toujours « absent ».
    exists: () => Promise.resolve(false),
    destroy: () => client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })),
    invalidateCaches: () => {
      revalidatePath(ADMIN_ASSETS_PATH)
    },
    onSuccess: () => ({ ok: true }),
    onUnknownError: () => ({ ok: false, message: "unknown_error" }),
  })
}
