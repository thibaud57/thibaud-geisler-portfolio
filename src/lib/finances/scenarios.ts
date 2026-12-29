import { rateAt, type DatedRate, type RateWithCeiling } from "@/lib/comptabilite/accounting-rates"
import { wholeEuroLevyCents } from "@/lib/comptabilite/invoice-amounts"

import { monthlyFromYearlyCents } from "./expenses"
import { ADJUSTMENT_FIELD_LABELS, FORECAST_FIELD_LABELS } from "./forecast"
import { roundToHalfDay } from "./half-days"
import { ceilingShare, microCeilingCents } from "./micro-ceiling"

// Le formulaire puis la carte.
export const SCENARIO_FIELD_LABELS = {
  name: "Nom",
  daysPerWeek: "Jours par semaine",
  dailyRate: ADJUSTMENT_FIELD_LABELS.dailyRate,
  workingDays: "Jours ouvrés",
  leaveDays: "Jours de congés",
  notes: ADJUSTMENT_FIELD_LABELS.notes,
  days: ADJUSTMENT_FIELD_LABELS.days,
  revenue: FORECAST_FIELD_LABELS.collected,
  levies: FORECAST_FIELD_LABELS.deductions,
  monthlyNet: "Net par mois",
} as const

export const MIN_DAYS_PER_WEEK = 0.5
export const MAX_DAYS_PER_WEEK = 5
export const DEFAULT_WORKING_DAYS = 218
export const DEFAULT_LEAVE_DAYS = 25

// Les scénarios chiffrent toujours l'année qui suit le jour de lecture.
export const scenarioYear = (today: Date): number => today.getUTCFullYear() + 1

export interface ScenarioLine {
  readonly daysPerWeek: number
  readonly dailyRate: number
  readonly workingDays: number
  readonly leaveDays: number
}

export const leaveExceedsWorkingDays = ({
  workingDays,
  leaveDays,
}: Pick<ScenarioLine, "workingDays" | "leaveDays">): boolean => leaveDays > workingDays

export interface ScenarioFigures {
  readonly year: number
  readonly days: number
  readonly revenueCents: number
  // Absents tant qu'aucun taux n'est en vigueur.
  readonly levies: {
    // Cotisations et impôt, en points de base.
    readonly rateBp: number
    readonly contributionsCents: number
    readonly taxCents: number
    readonly netCents: number
    readonly monthlyNetCents: number
  } | null
  readonly ceiling: ReturnType<typeof ceilingShare>
}

function leviesOf(revenueCents: number, rate: DatedRate): NonNullable<ScenarioFigures["levies"]> {
  // Arrondi à l'euro sur le total annuel, non facture par facture.
  const contributionsCents = wholeEuroLevyCents(revenueCents, rate.contributionRateBp)
  const taxCents = wholeEuroLevyCents(revenueCents, rate.taxProvisionRateBp)
  const netCents = revenueCents - contributionsCents - taxCents
  return {
    rateBp: rate.contributionRateBp + rate.taxProvisionRateBp,
    contributionsCents,
    taxCents,
    netCents,
    monthlyNetCents: monthlyFromYearlyCents(netCents),
  }
}

// Aux taux du 1er janvier de l'année chiffrée.
export function scenarioFigures(
  scenario: ScenarioLine,
  rates: readonly RateWithCeiling[],
  today: Date,
): ScenarioFigures {
  const year = scenarioYear(today)
  const days = roundToHalfDay(
    ((scenario.workingDays - scenario.leaveDays) * scenario.daysPerWeek) / 5,
  )
  const revenueCents = days * scenario.dailyRate * 100
  const rate = rateAt(rates, new Date(Date.UTC(year, 0, 1)))
  return {
    year,
    days,
    revenueCents,
    levies: rate === null ? null : leviesOf(revenueCents, rate),
    ceiling: ceilingShare(revenueCents, microCeilingCents(rates, year)),
  }
}
