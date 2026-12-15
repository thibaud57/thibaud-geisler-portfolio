import "server-only"
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3"

import { MISSION_FOLDER } from "@/lib/asset-keys"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import {
  DELIVERABLE_FILE_TYPES,
  type DeliverableExtension,
  deliverableExtensionOf,
} from "@/lib/missions/deliverable-files"
import {
  type MissionDocumentExtension,
  missionDocumentExtensionOf,
} from "@/lib/missions/document-files"
import { logger } from "@/lib/logger"
import { adminR2, R2_ADMIN_BUCKET } from "@/lib/r2"
import { getContentType } from "@/server/assets/serve-asset"
import { type DomainResult, fail, ok } from "@/server/result"

export type MissionFileError =
  | { code: "file_empty" }
  | { code: "file_too_large" }
  | { code: "file_type_not_allowed" }
  | { code: "file_type_mismatch" }

export type DeliverableFileError = Exclude<MissionFileError, { code: "file_type_mismatch" }>

export function checkMissionFile(
  file: File,
): DomainResult<{ extension: MissionDocumentExtension; contentType: string }, MissionFileError> {
  const extension = missionDocumentExtensionOf(file.name)
  if (extension === null) return fail({ code: "file_type_not_allowed" })
  if (file.size === 0) return fail({ code: "file_empty" })
  if (file.size > MAX_FILE_BYTES) return fail({ code: "file_too_large" })

  // Un type vide est toléré : certains navigateurs ne le renseignent pas. Un type renseigné
  // mais incohérent avec l'extension trahit un fichier renommé.
  const contentType = getContentType(file.name)
  if (file.type && file.type !== contentType) return fail({ code: "file_type_mismatch" })

  return ok({ extension, contentType })
}

// Ici, l'extension décide du type : le type annoncé par le navigateur est ignoré, il est trop souvent vide ou générique.
export function checkDeliverableFile(
  file: File,
): DomainResult<{ extension: DeliverableExtension; contentType: string }, DeliverableFileError> {
  const extension = deliverableExtensionOf(file.name)
  if (extension === null) return fail({ code: "file_type_not_allowed" })
  if (file.size === 0) return fail({ code: "file_empty" })
  if (file.size > MAX_FILE_BYTES) return fail({ code: "file_too_large" })

  return ok({ extension, contentType: DELIVERABLE_FILE_TYPES[extension] })
}

// Les constructeurs de clés (`asset-keys.ts`) bornent le dossier. Les clés des livrables (docx, xlsx, pptx, csv, txt, md)
// sortent volontairement de `validateAssetPath` : leur route les sert et l'écran Assets ne peut pas les supprimer.
export async function putMissionFile(key: string, file: File, contentType: string): Promise<void> {
  if (!key.startsWith(`${MISSION_FOLDER}/`)) {
    throw new Error(`Clé hors de ${MISSION_FOLDER} : ${key}`)
  }

  await adminR2.send(
    new PutObjectCommand({
      Bucket: R2_ADMIN_BUCKET,
      Key: key,
      Body: Buffer.from(await file.arrayBuffer()),
      ContentType: contentType,
      ContentLength: file.size,
    }),
  )
}

export async function deleteMissionFile(key: string): Promise<void> {
  await adminR2.send(new DeleteObjectCommand({ Bucket: R2_ADMIN_BUCKET, Key: key }))
}

export function newFileToken(): string {
  return crypto.randomUUID()
}

export interface StoredMissionFile {
  fileKey: string
  fileName: string
  contentType: string
  size: number
}

// Un objet que R2 refuse de supprimer reste orphelin : il se signale sans défaire l'écriture déjà validée.
export async function discardMissionFile(fileKey: string, orphanEvent: string): Promise<void> {
  try {
    await deleteMissionFile(fileKey)
  } catch (err) {
    logger.warn({ err, event: orphanEvent, key: fileKey })
  }
}

// Le dépôt précède l'écriture en base : un objet déposé dont l'écriture lève ou échoue est retiré.
export async function withStoredObject<T, E extends { code: string }>(
  stored: StoredMissionFile,
  file: File,
  orphanEvent: string,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E>> {
  await putMissionFile(stored.fileKey, file, stored.contentType)

  try {
    const result = await write(stored)
    if (!result.ok) await discardMissionFile(stored.fileKey, orphanEvent)
    return result
  } catch (err) {
    await discardMissionFile(stored.fileKey, orphanEvent)
    throw err
  }
}

export function withStoredMissionFile<T, E extends { code: string }>(
  file: File,
  keyOf: (token: string, extension: MissionDocumentExtension) => string,
  orphanEvent: string,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | MissionFileError>> {
  const checked = checkMissionFile(file)
  if (!checked.ok) return Promise.resolve(checked)

  const stored: StoredMissionFile = {
    fileKey: keyOf(newFileToken(), checked.value.extension),
    fileName: file.name,
    contentType: checked.value.contentType,
    size: file.size,
  }
  return withStoredObject(stored, file, orphanEvent, write)
}
