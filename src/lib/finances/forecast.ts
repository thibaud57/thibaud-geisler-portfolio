import { assertNever } from "@/lib/assert-never"
import type { RateWithCeiling } from "@/lib/comptabilite/accounting-rates"
import { computedDeductions, HOURS_PER_DAY } from "@/lib/comptabilite/invoice-amounts"
import { invoiceCompanies } from "@/lib/comptabilite/invoice-views"
import { addUtcMonths, DAY_MS, isWeekday } from "@/lib/date-time"
import type { InvoiceId, OpportunityId } from "@/lib/ids"
import { monthBounds } from "@/lib/missions/phases"
import { sum } from "@/lib/sum"
import type { AdminInvoice, AdminReportToInvoice } from "@/server/queries/comptabilite"
import type { CompanyRef } from "@/server/queries/company-ref"

import { roundToHalfDay } from "./half-days"
import { ceilingShare } from "./micro-ceiling"

// Tous les jours sont ceux des colonnes `@db.Date` : minuit UTC.

export const FORECAST_FIELD_LABELS = {
  month: "Mois",
  state: "État",
  clients: "Clients",
  invoices: "Factures liées",
  days: "Jours",
  produced: "CA produit",
  collected: "CA encaissé",
  expected: "Encaissement attendu",
  paidInvoices: "Factures encaissées",
  deductions: "Cotisations et impôt",
  net: "Net",
} as const

export const ADJUSTMENT_FIELD_LABELS = {
  days: "Jours facturés",
  dailyRate: "TJM",
  notes: "Notes",
} as const

export interface ForecastPhase {
  readonly missionId: OpportunityId
  // Le client final de la mission, à défaut le cocontractant de la phase.
  readonly client: CompanyRef | null
  readonly startDate: Date
  readonly endDate: Date
  readonly dailyRate: number
  readonly soldDays: number
}

export interface ForecastAdjustmentLine {
  readonly days: number
  readonly dailyRate: number
  readonly notes: string | null
}

export interface ForecastInput {
  readonly invoices: readonly AdminInvoice[]
  // Les seuls CRA à facturer (`isReportToInvoice`).
  readonly reports: readonly AdminReportToInvoice[]
  readonly phases: readonly ForecastPhase[]
  readonly adjustments: readonly (ForecastAdjustmentLine & { readonly month: Date })[]
  readonly rates: readonly RateWithCeiling[]
}

export type ForecastState = "EN_ATTENTE" | "A_FACTURER" | "PROJETE" | "ENCAISSE"

export interface ForecastInvoiceRef {
  readonly id: InvoiceId
  readonly number: string
}

export interface ForecastMonth {
  readonly month: Date
  readonly state: ForecastState | null
  readonly clients: readonly CompanyRef[]
  // Celles du mois travaillé.
  readonly invoices: readonly ForecastInvoiceRef[]
  // Celles payées dans le mois.
  readonly paidInvoices: readonly ForecastInvoiceRef[]
  readonly days: number
  readonly realCents: number
  readonly projectedCents: number
  readonly producedCents: number
  readonly collectedCents: number
  readonly expectedCents: number
  readonly deductionsCents: number
  readonly netCents: number
  // Factures encaissées dont le taux est connu.
  readonly ratedCount: number
  // Une facture encaissée sans taux : ses retenues et son net manquent.
  readonly partial: boolean
  readonly adjustable: boolean
  readonly adjustment: ForecastAdjustmentLine | null
  // La projection des phases, qu'un ajustement la remplace ou non.
  readonly suggestion: { readonly days: number; readonly dailyRate: number } | null
}

const monthKey = (day: Date): number => monthBounds(day).startDate.getTime()

const latestDay = (a: Date, b: Date): Date => (a > b ? a : b)

const inMonth = <T>(items: readonly T[], month: Date, dayOf: (item: T) => Date | null) =>
  items.filter((item) => {
    const day = dayOf(item)
    return day !== null && monthKey(day) === month.getTime()
  })

export function weekdaysBetween(from: Date, to: Date): number {
  const length = Math.max(0, Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1)
  return Array.from({ length }, (_, offset) => new Date(from.getTime() + offset * DAY_MS)).filter(
    isWeekday,
  ).length
}

// Les jours vendus au prorata des jours du lundi au vendredi, fériés compris.
export function projectedDays(phase: ForecastPhase, month: Date): number {
  const total = weekdaysBetween(phase.startDate, phase.endDate)
  if (total === 0) return 0
  const { startDate, endDate } = monthBounds(month)
  const covered = weekdaysBetween(
    latestDay(phase.startDate, startDate),
    phase.endDate < endDate ? phase.endDate : endDate,
  )
  return roundToHalfDay((phase.soldDays * covered) / total)
}

function invoicedDays({ unit, quantity }: AdminInvoice): number {
  switch (unit) {
    case "JOUR":
      return quantity
    case "HEURE":
      return roundToHalfDay(quantity / HOURS_PER_DAY)
    default:
      return assertNever(unit)
  }
}

interface Worked {
  readonly invoices: readonly AdminInvoice[]
  readonly reports: readonly AdminReportToInvoice[]
}

const workedIn = ({ invoices, reports }: ForecastInput, month: Date): Worked => ({
  invoices: inMonth(invoices, month, (invoice) => invoice.month),
  reports: inMonth(reports, month, (report) => report.month),
})

const workedDays = ({ invoices, reports }: Worked): number =>
  sum([...invoices.map(invoicedDays), ...reports.map((report) => report.workedDays)])

const workedCents = ({ invoices, reports }: Worked): number =>
  sum([
    ...invoices.map(({ amounts }) => amounts.htCents),
    ...reports.map(({ estimatedHtCents }) => estimatedHtCents),
  ])

interface Share {
  readonly client: CompanyRef | null
  readonly days: number
  readonly dailyRate: number
}

// Une mission déjà facturée ou à facturer ce mois ne s'y projette plus.
function projectedShares(
  phases: readonly ForecastPhase[],
  month: Date,
  { invoices, reports }: Worked,
): readonly Share[] {
  const billed = new Set([...invoices, ...reports].map(({ opportunityId }) => opportunityId))
  return phases.flatMap((phase) => {
    if (billed.has(phase.missionId)) return []
    const days = projectedDays(phase, month)
    return days > 0 ? [{ client: phase.client, days, dailyRate: phase.dailyRate }] : []
  })
}

const shareDays = (shares: readonly Share[]): number => sum(shares.map(({ days }) => days))

function suggestionOf(shares: readonly Share[]): ForecastMonth["suggestion"] {
  const [first, ...others] = shares
  if (first === undefined) return null
  const main = others.reduce((most, share) => (share.days > most.days ? share : most), first)
  return { days: shareDays(shares), dailyRate: main.dailyRate }
}

interface Projection extends Pick<ForecastMonth, "adjustable" | "adjustment" | "suggestion"> {
  readonly days: number
  readonly cents: number
  readonly clients: readonly (CompanyRef | null)[]
}

function adjustmentOf(input: ForecastInput, month: Date): ForecastAdjustmentLine | null {
  const [found] = inMonth(input.adjustments, month, (adjustment) => adjustment.month)
  if (found === undefined) return null
  const { days, dailyRate, notes } = found
  return { days, dailyRate, notes }
}

const isOpenMonth = (month: Date, today: Date): boolean =>
  month.getUTCFullYear() === today.getUTCFullYear() && month.getTime() >= monthKey(today)

// Ajustable : le mois du jour ou un suivant de son année, sans facture ni CRA à facturer.
export const isAdjustableMonth = (
  month: Date,
  today: Date,
  {
    invoices,
    reports,
  }: { readonly invoices: readonly unknown[]; readonly reports: readonly unknown[] },
): boolean => isOpenMonth(month, today) && invoices.length === 0 && reports.length === 0

const lineCents = ({ days, dailyRate }: Pick<Share, "days" | "dailyRate">): number =>
  days * dailyRate * 100

function projectionOf(input: ForecastInput, month: Date, today: Date, worked: Worked): Projection {
  const shares = isOpenMonth(month, today) ? projectedShares(input.phases, month, worked) : []
  const adjustable = isAdjustableMonth(month, today, worked)
  const adjustment = adjustable ? adjustmentOf(input, month) : null
  return {
    days: adjustment ? adjustment.days : shareDays(shares),
    cents: adjustment ? lineCents(adjustment) : sum(shares.map(lineCents)),
    clients: adjustment?.days === 0 ? [] : shares.map(({ client }) => client),
    adjustable,
    adjustment,
    suggestion: adjustable ? suggestionOf(shares) : null,
  }
}

interface AwaitedAmount {
  readonly on: Date
  readonly cents: number
}

// Ce qui reste à recevoir, au jour où on l'attend : jamais avant le mois du jour.
function awaitedAmounts(
  { invoices, reports }: ForecastInput,
  projected: readonly { readonly month: Date; readonly cents: number }[],
  today: Date,
): readonly AwaitedAmount[] {
  const { startDate: thisMonth } = monthBounds(today)
  // Un travail se paie le mois suivant.
  const afterWork = (month: Date, cents: number): AwaitedAmount => ({
    on: latestDay(addUtcMonths(month, 1), thisMonth),
    cents,
  })
  return [
    ...invoices
      .filter(({ paidOn }) => paidOn === null)
      .map(({ dueOn, amounts }) => ({ on: latestDay(dueOn, today), cents: amounts.htCents })),
    ...reports.map(({ month, estimatedHtCents }) => afterWork(month, estimatedHtCents)),
    ...projected.map(({ month, cents }) => afterWork(month, cents)),
  ]
}

const toInvoiceRef = ({ id, number }: AdminInvoice): ForecastInvoiceRef => ({ id, number })

function collectedIn(invoices: readonly AdminInvoice[], month: Date) {
  const paid = inMonth(invoices, month, (invoice) => invoice.paidOn)
  const deductions = computedDeductions(paid)
  return {
    paidInvoices: paid.map(toInvoiceRef),
    collectedCents: sum(paid.map(({ amounts }) => amounts.htCents)),
    deductionsCents: sum(
      deductions.map((line) => line.contributionsCents + line.taxProvisionCents),
    ),
    netCents: sum(deductions.map((line) => line.netCents)),
    ratedCount: deductions.length,
    partial: deductions.length < paid.length,
  }
}

function clientsOf(
  { invoices, reports }: Worked,
  projected: readonly (CompanyRef | null)[],
): readonly CompanyRef[] {
  const clients = [
    ...[...invoices, ...reports].map((worked) => invoiceCompanies(worked).main),
    ...projected.flatMap((client) => client ?? []),
  ]
  return [...new Map(clients.map((client) => [client.id, client])).values()]
}

function stateOf({ invoices, reports }: Worked, projectedDayCount: number): ForecastState | null {
  if (invoices.some(({ paidOn }) => paidOn === null)) return "EN_ATTENTE"
  if (reports.length > 0) return "A_FACTURER"
  if (projectedDayCount > 0) return "PROJETE"
  return invoices.length > 0 ? "ENCAISSE" : null
}

export function forecastYear(
  input: ForecastInput,
  year: number,
  today: Date,
): readonly ForecastMonth[] {
  const projections = Array.from({ length: 12 }, (_, index) => {
    const month = new Date(Date.UTC(year, index, 1))
    const worked = workedIn(input, month)
    return { month, worked, ...projectionOf(input, month, today, worked) }
  })
  // Seule l'année du jour attend encore de l'argent.
  const awaited = year === today.getUTCFullYear() ? awaitedAmounts(input, projections, today) : []
  return projections.map(({ month, worked, days, cents, clients, ...adjusting }) => {
    const realCents = workedCents(worked)
    return {
      month,
      state: stateOf(worked, days),
      clients: clientsOf(worked, clients),
      invoices: worked.invoices.map(toInvoiceRef),
      ...collectedIn(input.invoices, month),
      days: workedDays(worked) + days,
      realCents,
      projectedCents: cents,
      producedCents: realCents + cents,
      expectedCents: sum(inMonth(awaited, month, ({ on }) => on).map((amount) => amount.cents)),
      ...adjusting,
    }
  })
}

// L'année du jour, plus chaque année où une facture a été travaillée ou payée.
export function forecastYears({ invoices }: ForecastInput, today: Date): readonly number[] {
  const days = [
    today,
    ...invoices.flatMap(({ month, paidOn }) => (paidOn === null ? [month] : [month, paidOn])),
  ]
  return [...new Set(days.map((day) => day.getUTCFullYear()))].toSorted((a, b) => b - a)
}

const totalOf = (
  months: readonly ForecastMonth[],
  valueOf: (month: ForecastMonth) => number,
): number => sum(months.map(valueOf))

const anyPartial = (months: readonly ForecastMonth[]): boolean =>
  months.some((month) => month.partial)

// La colonne, la courbe et le plafond comptent l'attendu avec l'encaissé.
export const collectedAndExpectedCents = ({
  collectedCents,
  expectedCents,
}: Pick<ForecastMonth, "collectedCents" | "expectedCents">): number =>
  collectedCents + expectedCents

export function forecastFooter(months: readonly ForecastMonth[]) {
  return {
    days: totalOf(months, (month) => month.days),
    producedCents: totalOf(months, (month) => month.producedCents),
    collectedCents: totalOf(months, collectedAndExpectedCents),
    deductionsCents: totalOf(months, (month) => month.deductionsCents),
    netCents: totalOf(months, (month) => month.netCents),
    partial: anyPartial(months),
  }
}

export function forecastIndicators(months: readonly ForecastMonth[], ceilingCents: number | null) {
  const expectedTotalCents = totalOf(months, collectedAndExpectedCents)
  return {
    collectedCents: totalOf(months, (month) => month.collectedCents),
    paidCount: totalOf(months, (month) => month.paidInvoices.length),
    invoiceCount: totalOf(months, (month) => month.invoices.length),
    producedCents: totalOf(months, (month) => month.producedCents),
    projectedCents: totalOf(months, (month) => month.projectedCents),
    netCents: totalOf(months, (month) => month.netCents),
    ratedCount: totalOf(months, (month) => month.ratedCount),
    partial: anyPartial(months),
    ceiling: ceilingShare(expectedTotalCents, ceilingCents),
    expectedTotalCents,
  }
}

export function cumulative(months: readonly ForecastMonth[]) {
  return months.map(({ month }, index) => {
    const soFar = months.slice(0, index + 1)
    return {
      month,
      producedCents: totalOf(soFar, (line) => line.producedCents),
      collectedCents: totalOf(soFar, collectedAndExpectedCents),
    }
  })
}
