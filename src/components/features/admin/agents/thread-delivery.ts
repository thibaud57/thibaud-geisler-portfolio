import { followUpScope } from "@/lib/agent-jobs/follow-up-scope"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import type { RunPromptMode } from "@/lib/agent-jobs/prompt-mode"
import { assertNever } from "@/lib/assert-never"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import type { ToastText } from "./ThreadContentItem"
import { answerWithText, reportResult } from "./ThreadItems"
import type { Delivery, SentPiece } from "./use-prompt-draft"

// Une suite dont le délai est dépassé a pu créer son run chez agent-os : renvoyer le même texte et les mêmes
// pièces au même run rejoue la même clé (agent-os rend le run, le serveur l'enregistre) au lieu d'en créer un second.
const followUpKeys = createIdempotencyKeys()

interface FollowUp<TResult> {
  /** Run que le message suit : avec le texte et les pièces, il porte la clé. */
  runId: string
  text: string
  attachmentIds: string[]
  send: (idempotencyKey: string) => Promise<TResult>
  done: ToastText
  onConflict: () => void
}

/** Envoi d'une suite ou d'un message de reprise : sa clé, son toast, le résultat rendu à l'appelant. */
export async function sendFollowUp<TResult extends JobActionResult<unknown>>({
  runId,
  text,
  attachmentIds,
  send,
  done,
  onConflict,
}: FollowUp<TResult>): Promise<TResult> {
  const scope = followUpScope(runId, text, attachmentIds)
  const result = await send(followUpKeys.keyFor(scope))
  if (result.ok) followUpKeys.forget(scope)
  reportResult(result, done, onConflict)
  return result
}

interface ThreadDelivery {
  mode: RunPromptMode
  /** Run qui reçoit la réponse à la question attendue. */
  runId: string
  answered: ToastText
  onConflict: () => void
  /** Suite ou reprise, pour les fils qui en envoient. */
  followUp?: (text: string, attachmentIds: string[]) => Promise<Delivery>
}

const NOTHING_SENT: Delivery = { ok: false }

/** Ce que la saisie d'un fil de run envoie, selon son mode. */
export const threadDeliveryOf =
  ({ mode, runId, answered, onConflict, followUp }: ThreadDelivery) =>
  (text: string, pieces: readonly SentPiece[]): Promise<Delivery> => {
    const attachmentIds = pieces.map(({ id }) => id)
    switch (mode.kind) {
      case "answer":
        return answerWithText(
          { runId, question: mode.question, text, attachmentIds },
          answered,
          onConflict,
        )
      case "follow-up":
      case "restart":
        return followUp ? followUp(text, attachmentIds) : Promise.resolve(NOTHING_SENT)
      // La saisie est retenue ou absente : elle n'envoie rien
      case "hold":
      case "none":
        return Promise.resolve(NOTHING_SENT)
      default:
        return assertNever(mode)
    }
  }
