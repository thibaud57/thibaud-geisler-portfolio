import "server-only"

import type { DevCardStatus } from "@/generated/prisma/client"
import type { JournalState } from "@/lib/admin/journal"
import { isUnstartedDevCard } from "@/lib/dev/dev-cards"

const keptProjectRefusal = (count: number, noun: "card" | "audit" | "spec session"): string =>
  `This project has ${count} ${count === 1 ? noun : `${noun}s`}, so it cannot be deleted. Set its status to ARCHIVE with dev_update instead.`

export const KEPT_PROJECT_REFUSALS = {
  has_cards: (count: number): string => keptProjectRefusal(count, "card"),
  has_audits: (count: number): string => keptProjectRefusal(count, "audit"),
  has_sessions: (count: number): string => keptProjectRefusal(count, "spec session"),
}

// Les cartes, les audits et les sessions retiennent le projet pour tous ; un journal rempli est celui du propriétaire, que seul l'admin supprime avec le projet.
export function devProjectRefusal({
  journal,
  cardCount,
  auditCount,
  sessionCount,
}: {
  journal: JournalState
  cardCount: number
  auditCount: number
  sessionCount: number
}): string | null {
  if (cardCount > 0) return KEPT_PROJECT_REFUSALS.has_cards(cardCount)
  if (auditCount > 0) return KEPT_PROJECT_REFUSALS.has_audits(auditCount)
  if (sessionCount > 0) return KEPT_PROJECT_REFUSALS.has_sessions(sessionCount)
  return journal === "written"
    ? "This project has a written journal: only the owner deletes it, from the admin."
    : null
}

export const startedCardRefusal = (status: DevCardStatus): string =>
  `This card is ${status}: only the owner deletes it, from the admin.`

export const CARD_WITH_RUN_REFUSAL =
  "This card has a run: only the owner deletes it, from the admin."

export const CARD_WITH_PULL_REQUEST_REFUSAL =
  "This card has a pull request: only the owner deletes it, from the admin."

export function devCardRefusal({
  status,
  hasRun,
  hasPullRequest,
}: {
  status: DevCardStatus
  hasRun: boolean
  hasPullRequest: boolean
}): string | null {
  if (!isUnstartedDevCard(status)) return startedCardRefusal(status)
  if (hasPullRequest) return CARD_WITH_PULL_REQUEST_REFUSAL
  return hasRun ? CARD_WITH_RUN_REFUSAL : null
}
