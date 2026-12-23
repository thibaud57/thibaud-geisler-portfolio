import { DevCardPriority, type DevCardStatus } from "@/generated/prisma/browser"

// L'ordre de l'enum, du plus prioritaire au moins prioritaire.
const DEV_CARD_PRIORITIES = Object.values(DevCardPriority)

interface SortableDevCard {
  readonly priority: DevCardPriority
  readonly updatedAt: Date
}

export function compareDevCards(a: SortableDevCard, b: SortableDevCard): number {
  return (
    DEV_CARD_PRIORITIES.indexOf(a.priority) - DEV_CARD_PRIORITIES.indexOf(b.priority) ||
    b.updatedAt.getTime() - a.updatedAt.getTime()
  )
}

// Au-delà, la carte porte un travail : seul le propriétaire la supprime.
export const UNSTARTED_DEV_CARD_STATUSES = [
  "BACKLOG",
  "PRET",
] as const satisfies readonly DevCardStatus[]

export const isUnstartedDevCard = (status: DevCardStatus): boolean =>
  UNSTARTED_DEV_CARD_STATUSES.some((unstarted) => unstarted === status)

export const devCardRef = (number: number): string => `C-${number}`

/** Le numéro que désigne « C-22 » ou « 22 », `null` pour tout autre texte. */
export function parseDevCardRef(query: string): number | null {
  const digits = /^(?:c-)?(\d+)$/i.exec(query.trim())?.[1]
  return digits === undefined ? null : Number(digits)
}
