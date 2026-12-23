import { zReadRunAttachmentRunsRunIdAttachmentsAttachmentIdGetPath } from "@/generated/agent-os/zod.gen"
import { type Extension, extensionOfMime } from "@/lib/file-types"
import { getCurrentUser } from "@/lib/get-current-user"
import { logger } from "@/lib/logger"
import { openRunAttachment } from "@/server/agent-os/client"
import { relayFailureResponse } from "@/server/agent-os/errors"
import { servingHeadersOf } from "@/server/file-serving"

const log = logger.child({ route: "/admin/api/runs/[id]/attachments/[attachmentId]" })

// Des images matricielles seulement : servi depuis l'origine de l'admin, un SVG ou une page y exécuterait du script
const RUN_IMAGE_EXTENSIONS = ["png", "jpg", "webp", "gif"] as const satisfies readonly Extension[]

const mediaTypeOf = (contentType: string | null): string =>
  contentType?.split(";")[0]?.trim().toLowerCase() ?? ""

/** Relaie en flux les octets d'une image que la session d'un run a montrée. */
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
  const extension = extensionOfMime(
    RUN_IMAGE_EXTENSIONS,
    mediaTypeOf(upstream.headers.get("content-type")),
  )
  if (extension === null) {
    await upstream.body?.cancel()
    return new Response(null, { status: 415 })
  }

  return new Response(upstream.body, {
    headers: { ...servingHeadersOf(extension), "Cache-Control": "private, max-age=3600" },
  })
}
