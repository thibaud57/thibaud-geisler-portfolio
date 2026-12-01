import * as z from "zod"

import {
  ATTACHMENT_LIMITS,
  ATTACHMENT_TOO_LARGE_REASON,
  ATTACHMENT_TYPE_REFUSED_REASON,
  fileNameOf,
  type AttachmentUploadResponse,
} from "@/lib/assistant/attachments"
import { getCurrentUser } from "@/lib/get-current-user"
import { logger } from "@/lib/logger"
import { classifyJobError, INVALID_REQUEST_MESSAGE } from "@/server/actions/agent-jobs.types"
import { uploadAttachment } from "@/server/agent-os/client"
import type { AgentOsError } from "@/server/agent-os/errors"

const log = logger.child({ route: "/admin/api/attachments" })

// Contrôlé avant conversion : `z.coerce.number` lirait un en-tête absent comme 0, la borne de taille passerait et
// agent-os recevrait une longueur fausse pour un corps non vide
const contentLengthSchema = z.string().regex(/^\d+$/).transform(Number)
const LENGTH_REQUIRED_REASON = "Taille du fichier absente ou illisible"

const reply = (body: AttachmentUploadResponse, status: number): Response =>
  Response.json(body, { status })

// 413 et 415 d'agent-os rendent la raison du contrôle de la saisie : le refus se lit pareil avant et après l'envoi
function refusalOf(error: AgentOsError): Response {
  if (error.code === "rejected" && error.reason === "attachment_too_large") {
    return reply({ ok: false, reason: ATTACHMENT_TOO_LARGE_REASON }, 413)
  }
  if (error.code === "rejected" && error.reason === "attachment_type_refused") {
    return reply({ ok: false, reason: ATTACHMENT_TYPE_REFUSED_REASON }, 415)
  }
  // Ni le nom du fichier ni le corps d'agent-os : le code et le statut suffisent à diagnostiquer
  if (error.code !== "unreachable") {
    log.error({
      event: "agent_os:attachment_upload_failed",
      code: error.code,
      ...("status" in error ? { status: error.status } : {}),
    })
  }
  return reply({ ok: false, reason: classifyJobError(error).message }, 502)
}

/**
 * Relaie le corps brut vers `POST /attachments` d'agent-os, en flux : le fichier ne passe jamais en mémoire.
 * Hors du matcher de `src/proxy.ts`, qui sinon mettrait le corps en tampon et le tronquerait à 10 Mo.
 */
export async function POST(request: Request): Promise<Response> {
  await getCurrentUser()

  const size = contentLengthSchema.safeParse(request.headers.get("Content-Length"))
  if (!size.success) return reply({ ok: false, reason: LENGTH_REQUIRED_REASON }, 411)

  const name = fileNameOf(request.headers.get("Content-Disposition"))
  if (name === null || request.body === null) {
    return reply({ ok: false, reason: INVALID_REQUEST_MESSAGE }, 400)
  }

  // Refus sans appel amont : le navigateur contrôle déjà la taille, agent-os la borne aussi
  if (size.data > ATTACHMENT_LIMITS.maxBytes) {
    return reply({ ok: false, reason: ATTACHMENT_TOO_LARGE_REASON }, 413)
  }

  const uploaded = await uploadAttachment(request.body, { name, size: size.data })
  if (uploaded.ok) return reply({ ok: true, id: uploaded.value.id }, 201)
  // Pièce retirée en cours d'envoi : l'échec vient de l'abandon du navigateur, ni erreur ni Sentry
  if (request.signal.aborted) return new Response(null, { status: 499 })
  return refusalOf(uploaded.error)
}
