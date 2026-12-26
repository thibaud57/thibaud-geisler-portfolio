/** Motif d'un refus, commun aux actions des jobs et de l'assistant, lecture d'une conversation comprise. */
export type RefusalReason =
  "invalid_request" | "gone" | "expired" | "attachment_unavailable" | "agent_os"
