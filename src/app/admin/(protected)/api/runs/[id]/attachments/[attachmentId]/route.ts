import { zReadRunAttachmentRunsRunIdAttachmentsAttachmentIdGetPath } from "@/generated/agent-os/zod.gen"
import { ATTACHMENT_EXTENSIONS } from "@/lib/assistant/attachments"
import { extensionOfMime, isImageExtension } from "@/lib/file-types"
import { getCurrentUser } from "@/lib/get-current-user"
import { logger } from "@/lib/logger"
import { openRunAttachment } from "@/server/agent-os/client"
import { relayFailureResponse } from "@/server/agent-os/errors"
import { servingHeadersOf } from "@/server/file-serving"

const log = logger.child({ route: "/admin/api/runs/[id]/attachments/[attachmentId]" })

const mediaTypeOf = (contentType: string | null): string =>
  contentType?.split(";")[0]?.trim().toLowerCase() ?? ""

/** Relaie en flux les octets d'une pièce d'un run : image montrée par sa session ou pièce du propriétaire. */
export async function GET(
  request: Request,
  context: RouteContext<"/admin/api/runs/[id]/attachments/[attachmentId]">,
): Promise<Response> {
  await getCurrentUser()

  const { id, attachmentId } = await context.params
  const path = zReadRunAttachmentRunsRunIdAttachmentsAttachmentIdGetPath.safeParse({
    run_id: id,
    attachment_id: attachmentId,
  })
  if (!path.success) return new Response(null, { status: 404 })

  const opened = await openRunAttachment(path.data.run_id, path.data.attachment_id, request.signal)
  if (!opened.ok) return relayFailureResponse(opened.error, request.signal, log)

  const upstream = opened.value
  // Les types de pièce du contrat seuls : servi depuis l'origine de l'admin, un SVG ou une page y exécuterait du script
  const extension = extensionOfMime(
    ATTACHMENT_EXTENSIONS,
    mediaTypeOf(upstream.headers.get("content-type")),
  )
  if (extension === null) {
    await upstream.body?.cancel()
    return new Response(null, { status: 415 })
  }

  // Hors image, PDF compris, le fichier se télécharge sans jamais s'ouvrir sur l'origine de l'admin
  const serving = isImageExtension(extension) ? "inline" : "attachment"

  return new Response(upstream.body, {
    headers: {
      ...servingHeadersOf(extension, undefined, serving),
      "Cache-Control": "private, max-age=3600",
    },
  })
}
