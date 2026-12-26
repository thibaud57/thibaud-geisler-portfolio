import type { RunOut } from "@/generated/agent-os"
import type { RunEvent } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { DAY_MS, dateOrNull } from "@/lib/date-time"

export const CONVERSATION_RETENTION_DAYS = 30

export const CONVERSATION_EXPIRED_MESSAGE = "Cette conversation a expiré"
export const CONVERSATION_GONE_MESSAGE = "Cette conversation n'existe plus"

export function conversationExpiryCutoff(now: Date): Date {
  return new Date(now.getTime() - CONVERSATION_RETENTION_DAYS * DAY_MS)
}

/** Échue dès que le dernier message a 30 jours pile : la borne est incluse. */
export function isConversationExpired(lastMessageAt: Date, now: Date): boolean {
  return lastMessageAt.getTime() <= conversationExpiryCutoff(now).getTime()
}

/** Le texte d'une réponse arrive en blocs : un nouveau message ou tout autre événement ouvre un paragraphe. */
export function assembleReply(events: readonly RunEvent[]): string {
  const { closed, open } = events.reduce<{ closed: readonly string[]; open: string }>(
    (acc, event) => {
      if (event.type !== "text") return { closed: [...acc.closed, acc.open], open: "" }
      return event.startsMessage
        ? { closed: [...acc.closed, acc.open], open: event.text }
        : { ...acc, open: acc.open + event.text }
    },
    { closed: [], open: "" },
  )

  return [...closed, open].filter((segment) => segment !== "").join("\n\n")
}

export function replyExcerpt(markdown: string): string {
  return markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "")
    .replace(/(\*\*|__|\*|_|`)/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** Un message par tour (la question) plus un par réponse non vide. */
export function conversationMessageCount(turns: readonly { reply: string | null }[]): number {
  return turns.length + turns.filter((turn) => turn.reply !== null && turn.reply !== "").length
}

interface RunSettlement {
  outcome: "DONE" | "FAILED" | "INTERRUPTED"
  failureReason: string | null
  quotaResetsAt: Date | null
}

// `failure_reason` ouvert : cf. `zOpenFailureReason` (`src/server/agent-os/client.ts`).
export function turnSettlementOf(
  run: Pick<RunOut, "status" | "quota_resets_at"> & { failure_reason: string | null },
): RunSettlement | null {
  switch (run.status) {
    case "queued":
    case "running":
    case "waiting":
      return null
    case "done":
      return { outcome: "DONE", failureReason: null, quotaResetsAt: null }
    case "interrupted":
      return { outcome: "INTERRUPTED", failureReason: null, quotaResetsAt: null }
    case "failed":
      return {
        outcome: "FAILED",
        failureReason: run.failure_reason,
        quotaResetsAt: dateOrNull(run.quota_resets_at),
      }
    default:
      return assertNever(run.status)
  }
}
