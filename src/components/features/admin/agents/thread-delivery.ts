import { toast } from "sonner"

import { followUpScope } from "@/lib/agent-jobs/follow-up-scope"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import type { RunPromptMode } from "@/lib/agent-jobs/prompt-mode"
import { assertNever } from "@/lib/assert-never"
import { answerJobRun } from "@/server/actions/agent-jobs"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import type { ToastText } from "./ThreadContentItem"
import type { Delivery, SentPiece } from "./use-prompt-draft"

export const reportResult = (
  result: JobActionResult<unknown>,
  done: ToastText,
  onConflict: () => void,
): boolean => {
  if (!result.ok) {
    toast.error(result.message)
    // Le run a avancé : la carte ne doit plus offrir de bouton sur un état périmé
    if (result.conflict) onConflict()
    return false
  }
  toast.success(done.title, { description: done.description })
  return true
}

interface TextAnswer {
  runId: string
  question: string
  text: string
  attachmentIds: string[]
}

/** Réponse libre à la question que le run attend, avec ses pièces ; rend l'issue, dont le motif d'un refus. */
export const answerWithText = async (
  { runId, question, text, attachmentIds }: TextAnswer,
  done: ToastText,
  onConflict: () => void,
): Promise<JobActionResult<null>> => {
  const result = await answerJobRun(runId, { [question]: { kind: "text", text } }, attachmentIds)
  reportResult(result, done, onConflict)
  return result
}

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
      case "hold":
      case "none":
        return Promise.resolve(NOTHING_SENT)
      default:
        return assertNever(mode)
    }
  }
