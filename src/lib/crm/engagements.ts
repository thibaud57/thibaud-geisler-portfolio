import { CircleCheck } from "lucide-react"

import type { ContractStatus } from "@/generated/prisma/client"
import { splitDetailsSections } from "@/lib/crm/details-sections"
import { nullsLastBy } from "@/lib/crm/sort"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { formatShortMonthYear } from "@/lib/date-time"
import { isFreelanceContract, missionPeriod } from "@/lib/missions/missions"
import { monthBounds, type PhasePeriod } from "@/lib/missions/phases"
import { formatProjectDuration } from "@/lib/projects"
import { tintedIcon } from "@/lib/tinted-icon"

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
  if (!engagementHasEndMonth(engagement.contract)) return followedPeriod(engagement)
  return {
    start: engagement.startMonth,
    end: engagement.endMonth === null ? null : monthBounds(engagement.endMonth).endDate,
  }
}

// La période d'une mission freelance, lue aussi par sa page de suivi.
export function followedPeriod(
  mission: Omit<EngagementTimeline, "contract" | "endMonth">,
): EngagementPeriod {
  const span = missionPeriod(mission)
  return span === null
    ? { start: mission.startMonth, end: null }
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

// Casse et espaces de bord ne font pas un changement de rôle.
const comparableRole = (role: string): string => role.trim().toLocaleLowerCase("fr")

// Le rôle de sortie ne se montre que s'il diffère du rôle d'entrée.
export function engagementRoleLines(engagement: {
  readonly role: string | null
  readonly journalFields: { readonly exitRole: string | null }
}): StackedLines | null {
  const {
    role,
    journalFields: { exitRole },
  } = engagement
  const changed =
    exitRole !== null && (role === null || comparableRole(exitRole) !== comparableRole(role))
  const exit = changed ? `→ ${exitRole}` : null
  if (role === null) return exit === null ? null : { primary: exit, secondary: null }
  return { primary: role, secondary: exit }
}

export function engagementSubject(engagement: {
  readonly company: { readonly name: string } | null
  readonly title: string
}): string {
  return engagement.company?.name ?? engagement.title
}

export type JournalState = "written" | "to_write"

// « À écrire » n'a ni libellé ni glyphe : une liste le rend par sa cellule vide, seul « Rempli » se montre en badge.
export const JOURNAL_WRITTEN_BADGE = {
  label: "Rempli",
  icon: tintedIcon(CircleCheck, "success"),
} as const

export const JOURNAL_EMPTY_LABEL = "Aucun bilan pour l'instant."

// Tout texte hors des lignes de titre compte, celui d'avant le premier titre et celui d'un bilan sans titre compris ; le gabarit seul ou des sections vidées restent « à écrire ».
export function journalState(details: string | null): JournalState {
  const written = splitDetailsSections(details ?? "").some(
    ({ chunk, title }) =>
      (title === undefined ? chunk : chunk.split("\n").slice(1).join("\n")).trim() !== "",
  )
  return written ? "written" : "to_write"
}
