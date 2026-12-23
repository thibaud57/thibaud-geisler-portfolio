import "server-only"

import type { DevCardStatus } from "@/generated/prisma/client"
import type { JournalState } from "@/lib/admin/journal"
import { isUnstartedDevCard } from "@/lib/dev/dev-cards"

export const hasCardsRefusal = (cardCount: number): string =>
  `This project has ${cardCount} ${cardCount === 1 ? "card" : "cards"}, so it cannot be deleted. Set its status to ARCHIVE with dev_update instead.`

// Les cartes retiennent le projet pour tous ; un journal rempli est celui du propriétaire, que seul l'admin supprime avec le projet.
export function devProjectRefusal({
  journal,
  cardCount,
}: {
  journal: JournalState
  cardCount: number
}): string | null {
  if (cardCount > 0) return hasCardsRefusal(cardCount)
  return journal === "written"
    ? "This project has a written journal: only the owner deletes it, from the admin."
    : null
}

export const startedCardRefusal = (status: DevCardStatus): string =>
  `This card is ${status}: only the owner deletes it, from the admin.`

export const devCardRefusal = (status: DevCardStatus): string | null =>
  isUnstartedDevCard(status) ? null : startedCardRefusal(status)
