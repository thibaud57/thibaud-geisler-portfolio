import { GetObjectCommand, NoSuchKey } from "@aws-sdk/client-s3"

import { MAX_REQUEST_BODY_BYTES } from "@/lib/file-limits"
import { extensionIn } from "@/lib/file-types"
import { getCurrentUser } from "@/lib/get-current-user"
import { workstreamDeliverableIdSchema } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { DELIVERABLE_EXTENSIONS } from "@/lib/missions/deliverable-files"
import { adminR2, R2_ADMIN_BUCKET } from "@/lib/r2"
import { invalidateMissionCaches } from "@/server/actions/_support/mission-caches"
import { servingHeadersOf } from "@/server/file-serving"
import { attachDeliverableFile } from "@/server/missions/workstream-deliverables"
import { findDeliverableFileForAdmin } from "@/server/queries/workstreams"

const log = logger.child({ route: "/admin/api/deliverables/[id]/file" })

type Context = RouteContext<"/admin/api/deliverables/[id]/file">

const refusal = (code: string, status: number): Response => Response.json({ code }, { status })

const notFound = (): Response => refusal("not_found", 404)

/**
 * Dépose le fichier d'un livrable. Hors du matcher de `src/proxy.ts`, qui sinon mettrait le corps en tampon
 * en mémoire : la route vérifie elle-même la session.
 */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  await getCurrentUser()

  const id = workstreamDeliverableIdSchema.safeParse((await params).id)
  if (!id.success) return notFound()

  const announced = Number(request.headers.get("content-length"))
  // Le garde écarte un corps manifestement trop gros avant de le mettre en mémoire
  if (announced > MAX_REQUEST_BODY_BYTES) {
    return refusal("file_too_large", 400)
  }

  // `formData()` lève une `TypeError` quand le corps n'est pas du multipart
  const form = await request.formData().catch((err: unknown) => {
    if (err instanceof TypeError) return null
    throw err
  })
  const file = form?.get("file")
  if (!(file instanceof File)) return refusal("file_missing", 400)

  const result = await attachDeliverableFile(id.data, file)
  if (result.ok) {
    invalidateMissionCaches()
    return Response.json({ ok: true })
  }
  return result.error.code === "not_found" ? notFound() : refusal(result.error.code, 400)
}

/** Relaie l'objet R2 en flux, sans le charger en mémoire. */
export async function GET(_request: Request, { params }: Context): Promise<Response> {
  await getCurrentUser()

  const id = workstreamDeliverableIdSchema.safeParse((await params).id)
  if (!id.success) return notFound()

  const stored = await findDeliverableFileForAdmin(id.data)
  if (stored === null) return notFound()

  // Un fichier annoncé par la base mais absent du bucket est une incohérence à tracer, pas un 404 banal
  const missingObject = (): Response => {
    log.error({ event: "workstream_deliverable:file_body_missing", deliverableId: id.data })
    return notFound()
  }

  // La clé est construite sur l'extension prouvée au dépôt : une autre est une incohérence, pas un cas à servir.
  const extension = extensionIn(DELIVERABLE_EXTENSIONS, stored.fileKey)
  if (extension === null) throw new Error(`Livrable ${id.data} : extension inconnue dans sa clé`)

  try {
    const object = await adminR2.send(
      new GetObjectCommand({ Bucket: R2_ADMIN_BUCKET, Key: stored.fileKey }),
    )
    if (!object.Body) return missingObject()

    return new Response(object.Body.transformToWebStream(), {
      headers: {
        ...servingHeadersOf(extension, stored.fileName),
        // Le fichier se remplace sous le même livrable : jamais servi depuis un cache
        "Cache-Control": "no-store",
        ...(object.ContentLength !== undefined && {
          "Content-Length": String(object.ContentLength),
        }),
      },
    })
  } catch (err) {
    if (err instanceof NoSuchKey) return missingObject()
    throw err
  }
}
