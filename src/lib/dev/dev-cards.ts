import {
  Bug,
  CircleCheck,
  CircleDashed,
  CircleDot,
  ClipboardList,
  Eye,
  FileText,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react"

import { DevCardPriority, DevCardStatus, DevCardType } from "@/generated/prisma/browser"
import type { DevCardOrigin } from "@/generated/prisma/client"
import { groupByStatus } from "@/lib/admin/board-columns"
import { isWithinBoardPeriod, type BoardPeriod } from "@/lib/admin/board-period"
import type { IconComponent } from "@/lib/icons"
import { tintedIcons } from "@/lib/tinted-icon"

// Un même mot pour le board, le journal, la fiche et le formulaire.
export const DEV_CARD_FIELD_LABELS = {
  card: "Carte",
  title: "Titre",
  projectId: "Projet",
  status: "Statut",
  type: "Type",
  priority: "Priorité",
  origin: "Origine",
  subproject: "Spec et plan",
  sentryIssue: "Issue Sentry",
  notes: "Notes",
  updatedAt: "Mise à jour",
  run: "Run",
  pullRequest: "Pull request",
} as const

// L'ordre de l'enum est celui des colonnes du board.
export const DEV_CARD_STATUSES: readonly DevCardStatus[] = Object.values(DevCardStatus)

export const DEV_CARD_TYPES: readonly DevCardType[] = Object.values(DevCardType)
// L'ordre de l'enum, du plus prioritaire au moins prioritaire.
export const DEV_CARD_PRIORITIES: readonly DevCardPriority[] = Object.values(DevCardPriority)

export const DEV_CARD_STATUS_LABELS: Record<DevCardStatus, string> = {
  BACKLOG: "Backlog",
  PRET: "Prêt",
  EN_COURS: "En cours",
  EN_REVUE: "En revue",
  FAIT: "Fait",
}

export const DEV_CARD_TYPE_LABELS: Record<DevCardType, string> = {
  FEATURE: "Feature",
  BUG: "Bug",
  AUDIT: "Audit",
  DETTE: "Dette",
  DOCS: "Docs",
}

export const DEV_CARD_ORIGIN_LABELS: Record<DevCardOrigin, string> = {
  ADMIN: "Admin",
  CLAUDE_CODE: "Claude Code",
  AUDIT: "Audit",
}

export const DEV_CARD_STATUS_ICONS: Record<DevCardStatus, IconComponent> = tintedIcons({
  BACKLOG: [CircleDot, "muted"],
  PRET: [ClipboardList, "primary"],
  EN_COURS: [CircleDashed, "info"],
  EN_REVUE: [Eye, "warning"],
  FAIT: [CircleCheck, "success"],
})

// Une catégorie n'a pas de teinte, contrairement à un état.
export const DEV_CARD_TYPE_ICONS: Record<DevCardType, IconComponent> = {
  FEATURE: Sparkles,
  BUG: Bug,
  AUDIT: ShieldCheck,
  DETTE: Wrench,
  DOCS: FileText,
}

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

// L'ordre d'une liste de cartes, le board gardant celui de la lecture (priorité d'abord).
export const devCardsByLatestUpdate = <T extends { readonly updatedAt: Date }>(
  cards: readonly T[],
): readonly T[] => cards.toSorted((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())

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

export const isOpenDevCard = (status: DevCardStatus): boolean => status !== "FAIT"

export const openCardCount = (cards: readonly { readonly status: DevCardStatus }[]): number =>
  cards.filter(({ status }) => isOpenDevCard(status)).length

// Seules les cartes faites sortent du board avec l'âge : la période ne cache jamais du travail à faire.
export function devCardsWithinPeriod<T extends { status: DevCardStatus; updatedAt: Date }>(
  cards: readonly T[],
  period: BoardPeriod,
  now: Date,
): readonly T[] {
  return cards.filter(
    (card) => isOpenDevCard(card.status) || isWithinBoardPeriod(card.updatedAt, period, now),
  )
}

export function devBoardColumns<T extends { status: DevCardStatus }>(
  cards: readonly T[],
): { status: DevCardStatus; items: readonly T[] }[] {
  return groupByStatus(DEV_CARD_STATUSES, cards)
}
