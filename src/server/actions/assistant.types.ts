import { ATTACHMENT_UNAVAILABLE_MESSAGE } from "@/lib/assistant/attachments"
import type { AgentOsError } from "@/server/agent-os/errors"

import { classifyJobError } from "./agent-jobs.types"

export type { AssistantConversationView } from "@/server/assistant/turns"

// `reason` pilote la fenêtre (repartir de zéro, rejoindre les pièces), `message` seul s'affiche.
export type AssistantRefusalReason =
  "invalid_request" | "gone" | "expired" | "attachment_unavailable" | "agent_os"

export interface AssistantRefusal {
  readonly ok: false
  readonly reason: AssistantRefusalReason
  readonly message: string
}

export type AssistantActionResult<T> = { readonly ok: true; readonly value: T } | AssistantRefusal

const CONVERSATION_BUSY_MESSAGE = "Un tour est déjà en cours dans cette conversation"
const CONVERSATION_NOT_FOUND_MESSAGE =
  "Cette conversation n'existe plus côté agent-os : commencez-en une nouvelle"

type RefusalParts = Pick<AssistantRefusal, "reason" | "message">
type RejectionReason = Extract<AgentOsError, { code: "rejected" }>["reason"]

// Refus propres à l'assistant ; tout autre refus d'agent-os se lit comme celui d'un job
const ASSISTANT_REJECTIONS: Partial<Record<RejectionReason, RefusalParts>> = {
  conversation_busy: { reason: "agent_os", message: CONVERSATION_BUSY_MESSAGE },
  conversation_not_found: { reason: "agent_os", message: CONVERSATION_NOT_FOUND_MESSAGE },
  attachment_unavailable: {
    reason: "attachment_unavailable",
    message: ATTACHMENT_UNAVAILABLE_MESSAGE,
  },
}

export function assistantRefusalOf(error: AgentOsError): AssistantRefusal {
  const parts = (error.code === "rejected" ? ASSISTANT_REJECTIONS[error.reason] : undefined) ?? {
    reason: "agent_os",
    message: classifyJobError(error).message,
  }
  return { ok: false, ...parts }
}

export const assistantErrorMessage = (error: AgentOsError): string =>
  assistantRefusalOf(error).message
