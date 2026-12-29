import { CircleCheck, CircleDashed, CircleDot, Clock } from "lucide-react"

import { formatDayCount } from "@/lib/crm/opportunities"
import { formatEuros, formatWholeEuros } from "@/lib/currency"
import { formatMonth, ofMonth } from "@/lib/date-time"
import type { IconComponent } from "@/lib/icons"
import { capitalize } from "@/lib/text"
import { tintedIcons } from "@/lib/tinted-icon"

import type { ForecastMonth, ForecastState } from "./forecast"
import type { ScenarioLine } from "./scenarios"

// Dans l'ordre des options du filtre.
export const FORECAST_STATE_LABELS: Record<ForecastState, string> = {
  ENCAISSE: "Encaissé",
  EN_ATTENTE: "En attente",
  A_FACTURER: "À facturer",
  PROJETE: "Projeté",
}

export const FORECAST_STATE_ICONS: Record<ForecastState, IconComponent> = tintedIcons({
  ENCAISSE: [CircleCheck, "success"],
  EN_ATTENTE: [Clock, "warning"],
  A_FACTURER: [CircleDot, "muted"],
  PROJETE: [CircleDashed, "info"],
})

export const yearLabel = (year: number, today: Date): string =>
  year === today.getUTCFullYear() ? `${year}, année en cours` : String(year)

export const EXPECTED_HINT = "Attendu, pas encore encaissé"

export const MONTH_NOT_ADJUSTABLE_MESSAGE = "Ce mois ne s'ajuste plus."

// De l'argent est arrivé sans qu'aucun taux ne dise ce qu'il en reste.
export const isNetUnknown = ({
  collectedCents,
  ratedCount,
}: Pick<ForecastMonth, "collectedCents" | "ratedCount">): boolean =>
  collectedCents !== 0 && ratedCount === 0

// Rien d'encaissé ou aucun taux : la case du net reste vide.
export const shownNetCents = (
  month: Pick<ForecastMonth, "collectedCents" | "ratedCount" | "netCents">,
): number | null => (month.collectedCents === 0 || isNetUnknown(month) ? null : month.netCents)

export const isMixedMonth = ({
  realCents,
  projectedCents,
}: Pick<ForecastMonth, "realCents" | "projectedCents">): boolean =>
  realCents !== 0 && projectedCents !== 0

export const monthName = (month: Date): string => capitalize(formatMonth(month))

export const projectedPart = (cents: number): string => `dont ${formatWholeEuros(cents)} projetés`

export function projectionNote(months: readonly ForecastMonth[]): string | null {
  const first = months.find(({ projectedCents }) => projectedCents > 0)
  return first
    ? `À partir ${ofMonth(first.month)}, les mois sont projetés depuis les phases de mission.`
    : null
}

const dayCount = (days: number): string => `${formatDayCount(days)} ${days > 1 ? "jours" : "jour"}`

export const scenarioRhythm = ({ daysPerWeek, dailyRate, leaveDays }: ScenarioLine): string =>
  `${dayCount(daysPerWeek)} par semaine à ${formatEuros(dailyRate)}, ${dayCount(leaveDays)} de congés`
