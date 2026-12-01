import {
  TRANSCRIPTION_LIMITS,
  type TranscriptionFailure,
  type TranscriptionResponse,
} from "@/lib/assistant/transcription"
import { getCurrentUser } from "@/lib/get-current-user"
import { logger } from "@/lib/logger"
import { contentLengthSchema } from "@/lib/schemas/content-length"
import { transcribeAudio } from "@/server/agent-os/client"
import type { AgentOsError } from "@/server/agent-os/errors"

const log = logger.child({ route: "/admin/api/transcriptions" })

const reply = (body: TranscriptionResponse, status: number): Response =>
  Response.json(body, { status })

const failure = (reason: TranscriptionFailure, status: number): Response =>
  reply({ ok: false, failure: reason }, status)

function failureOf(error: AgentOsError): Response {
  // 503 d'agent-os : modèle ou clé absents, clé refusée ou crédit épuisé, à régler dans sa configuration
  if (error.code === "rejected" && error.reason === "transcription_unavailable") {
    log.warn({ event: "agent_os:transcription_unavailable", requestId: error.requestId })
    return failure("unavailable", 503)
  }
  // `unreachable` est déjà loggué par le client
  if (error.code !== "unreachable") {
    log.error({
      event: "agent_os:transcription_failed",
      code: error.code,
      ...("status" in error ? { status: error.status } : {}),
      ...(error.code === "rejected" ? { reason: error.reason } : {}),
    })
  }
  return failure("failed", 502)
}

/** Relaie l'enregistrement de la dictée vers `POST /transcriptions` d'agent-os. */
export async function POST(request: Request): Promise<Response> {
  await getCurrentUser()

  const size = contentLengthSchema.safeParse(request.headers.get("Content-Length"))
  if (!size.success || size.data === 0 || request.body === null) return failure("failed", 400)
  // Refus sans appel amont : l'enregistrement est borné en durée et en débit, agent-os borne aussi
  if (size.data > TRANSCRIPTION_LIMITS.maxBytes) return failure("failed", 413)

  const transcribed = await transcribeAudio(request.body, size.data)
  if (transcribed.ok) return reply({ ok: true, text: transcribed.value.text }, 200)
  // Dictée annulée pendant la transcription : l'échec vient de l'abandon du navigateur, ni erreur ni Sentry
  if (request.signal.aborted) return new Response(null, { status: 499 })
  return failureOf(transcribed.error)
}
