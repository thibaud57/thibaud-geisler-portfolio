import { CircleCheck } from "lucide-react"

import type { ContractStatus } from "@/generated/prisma/client"
import { splitDetailsSections } from "@/lib/crm/details-sections"
import { nullsLastBy } from "@/lib/crm/sort"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { formatShortMonthYear } from "@/lib/date-time"
import { isFreelanceContract, missionPeriod } from "@/lib/missions/missions"
import { monthBounds, type PhasePeriod } from "@/lib/missions/phases"
import { formatProjectDuration } from "@/lib/projects"

// Libellés propres au journal : les données de l'opportunité gardent ceux d'`OPPORTUNITY_FIELD_LABELS`.
export const ENGAGEMENT_FIELD_LABELS = {
  engagement: "Expérience",
  exitRole: "Rôle de sortie",
  endMonth: "Mois de fin",
  period: "Période",
  journal: "Journal",
  details: "Bilan",
  notes: "Notes",
  tracking: "Suivi",
} as const

export const HISTORY_PAGE = {
  title: "Historique",
  subtitle: "Expériences, tous contrats, de la plus récente à la plus ancienne.",
} as const

const PERIOD_UNKNOWN_LABEL = "Non renseignée"
const PERIOD_ONGOING_LABEL = "en cours"

// Jours calendaires (colonnes `@db.Date`, minuit UTC), fin incluse ; `null` tant que la date manque.
export interface EngagementPeriod {
  readonly start: Date | null
  readonly end: Date | null
}

interface EngagementTimeline {
  readonly contract: ContractStatus | null
  readonly startMonth: Date | null
  readonly durationMonths: number | null
  readonly endMonth: Date | null
  readonly phases: readonly PhasePeriod[]
}

// La fin d'un freelance vient de ses phases : seuls les autres contrats ont un mois de fin.
export const engagementHasEndMonth = (contract: ContractStatus | null): boolean =>
  !isFreelanceContract(contract)

// Le freelance suit ses phases (à défaut `startMonth` et la durée), les autres contrats leur `endMonth` : un mois de fin court jusqu'à son dernier jour.
export function engagementPeriod(engagement: EngagementTimeline): EngagementPeriod {
  if (engagementHasEndMonth(engagement.contract)) {
    return {
      start: engagement.startMonth,
      end: engagement.endMonth === null ? null : monthBounds(engagement.endMonth).endDate,
    }
  }
  const span = missionPeriod(engagement)
  return span === null
    ? { start: engagement.startMonth, end: null }
    : { start: span.startDate, end: span.endDate }
}

export function isEngagementOngoing(period: EngagementPeriod, today: Date): boolean {
  return (
    period.start !== null && period.start <= today && (period.end === null || period.end >= today)
  )
}

// Début décroissant, les engagements sans début en dernier.
export const compareEngagements = nullsLastBy<{ readonly period: EngagementPeriod }>(
  ({ period }) => period.start,
  -1,
)

// « avr. 2022 → oct. 2025 » ; sans fin, « en cours » seulement tant que l'engagement court.
export function formatEngagementPeriod(period: EngagementPeriod, ongoing: boolean): string {
  if (period.start === null) return PERIOD_UNKNOWN_LABEL
  const start = formatShortMonthYear(period.start)
  if (period.end !== null) return `${start} → ${formatShortMonthYear(period.end)}`
  return ongoing ? `${start} → ${PERIOD_ONGOING_LABEL}` : start
}

// La période et sa durée dessous : la colonne Période de l'Historique et la carte de la fiche.
export function engagementPeriodLines(
  period: EngagementPeriod,
  ongoing: boolean,
  now: Date,
): StackedLines {
  return {
    primary: formatEngagementPeriod(period, ongoing),
    secondary: formatProjectDuration(period.start, period.end, now),
  }
}

export function engagementRoleLines(engagement: {
  readonly role: string | null
  readonly journalFields: { readonly exitRole: string | null }
}): StackedLines | null {
  const {
    role,
    journalFields: { exitRole },
  } = engagement
  if (role === null) return exitRole === null ? null : { primary: `→ ${exitRole}`, secondary: null }
  return { primary: role, secondary: exitRole === null ? null : `→ ${exitRole}` }
}

export function engagementSubject(engagement: {
  readonly company: { readonly name: string } | null
  readonly title: string
}): string {
  return engagement.company?.name ?? engagement.title
}

export type JournalState = "written" | "to_write"

// « À écrire » n'a ni libellé ni glyphe : une liste le rend par sa cellule vide, seul « Rempli » se montre en badge.
export const JOURNAL_WRITTEN_BADGE = { label: "Rempli", icon: CircleCheck } as const

export const JOURNAL_EMPTY_LABEL = "Aucun bilan pour l'instant."

// Tout texte hors des lignes de titre compte, celui d'avant le premier titre et celui d'un bilan sans titre compris ; le gabarit seul ou des sections vidées restent « à écrire ».
export function journalState(details: string | null): JournalState {
  const written = splitDetailsSections(details ?? "").some(
    ({ chunk, title }) =>
      (title === undefined ? chunk : chunk.split("\n").slice(1).join("\n")).trim() !== "",
  )
  return written ? "written" : "to_write"
}
