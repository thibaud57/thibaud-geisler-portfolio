import type { RunStatus } from "@/generated/agent-os"
import { assertNever } from "@/lib/assert-never"

import type { Thread } from "./thread"

export type RunPromptMode =
  | { kind: "none" }
  | { kind: "hold" }
  | { kind: "answer"; question: string }
  | { kind: "follow-up" }
  | { kind: "restart" }

interface PromptedRun {
  /** Message de la chaîne illisible, `null` sinon. */
  unreadable: string | null
  /** `null` tant que la chaîne n'est pas lue. */
  status: RunStatus | null
  thread: Pick<Thread, "pending">
  /** Une suite vient d'être demandée : son run n'a pas encore émis d'événement. */
  awaitingNewRun: boolean
}

/**
 * Mode de la saisie d'un fil de run ; `followUps` : un run terminé y prend une suite ; `restarts` : un run en échec
 * ou arrêté y reprend par un message.
 */
export function runPromptModeOf(
  { unreadable, status, thread: { pending }, awaitingNewRun }: PromptedRun,
  { followUps, restarts = false }: { followUps: boolean; restarts?: boolean },
): RunPromptMode {
  if (unreadable !== null || status === null) return { kind: "none" }
  // Le fil montre encore la fin du run précédent
  if (awaitingNewRun) return { kind: "hold" }

  switch (status) {
    case "queued":
    case "running":
      return { kind: "hold" }
    case "waiting":
      // Un questionnaire et un accord se répondent par leur carte
      return pending.kind === "question"
        ? { kind: "answer", question: pending.question }
        : { kind: "hold" }
    case "done":
      // L'état lu avec la chaîne précède le rejeu : la suite ne s'offre que sur un fil qui l'a rejoué
      return followUps && pending.kind === "follow-up" ? { kind: "follow-up" } : { kind: "none" }
    // agent-os ne reprend par un message que certains runs échoués ou arrêtés
    case "failed":
    case "interrupted":
      return restarts ? { kind: "restart" } : { kind: "none" }
    default:
      return assertNever(status)
  }
}
