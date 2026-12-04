import { z } from "zod"

// Contrat de `POST /transcriptions` (`src/server/agent-os/openapi.json`) : WebM Opus du `MediaRecorder` de Chrome, 2 Mio au plus
export const TRANSCRIPTION_LIMITS = { maxBytes: 2 * 1024 * 1024, maxSeconds: 120 } as const

export const TRANSCRIPTION_CONTENT_TYPE = "audio/webm"
export const RECORDER_MIME_TYPE = `${TRANSCRIPTION_CONTENT_TYPE};codecs=opus`
// 120 s à 64 kbit/s font environ 960 Ko : la borne de 2 Mio tient quel que soit le débit par défaut du navigateur
export const RECORDER_BITS_PER_SECOND = 64_000

export const TRANSCRIPTION_PATH = "/admin/api/transcriptions"

// `unavailable` : agent-os n'a pas de transcription configurée, le repli reste coupé jusqu'au rechargement
const transcriptionFailureSchema = z.enum(["unavailable", "failed"])
export type TranscriptionFailure = z.infer<typeof transcriptionFailureSchema>

/** Réponse de `POST /admin/api/transcriptions`, relue par la dictée. Un texte vide signale un silence. */
export const transcriptionResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), text: z.string() }),
  z.object({ ok: z.literal(false), failure: transcriptionFailureSchema }),
])

export type TranscriptionResponse = z.infer<typeof transcriptionResponseSchema>

export const MICROPHONE_UNAVAILABLE_TOAST = "Micro inaccessible"

export const TRANSCRIPTION_FAILURE_TOASTS = {
  unavailable: "Dictée indisponible pour le moment",
  failed: "Transcription impossible, réessayez",
} as const satisfies Record<TranscriptionFailure, string>
