import { sum } from "@/lib/sum"
import type { AdminLoan } from "@/server/queries/finances"

import { balanceAt, loanEnd, projectLoan } from "./loan-projection"
import { isOwedLoan, latestBalance, owedMonthlyCents, type LoanLine } from "./loans"

const BALANCE_CHART_STEPS = 6

function owedAtYearStart(loan: LoanLine, year: number): number {
  const previousYearEnd = new Date(Date.UTC(year - 1, 11, 31))
  if (loan.startedOn > previousYearEnd) return loan.capitalCents
  const earlier = loan.balances.filter((balance) => balance.on <= previousYearEnd)
  // Sans relevé antérieur, le capital compterait comme remboursé dans l'année tout ce qui l'a été depuis l'origine.
  if (earlier.length === 0) {
    return loan.balances.reduce((a, b) => (b.on < a.on ? b : a)).balanceCents
  }
  // Le relevé seul compterait jusqu'à douze mois « depuis janvier », le calcul seul monte quand la mensualité est sous les intérêts.
  return Math.min(
    latestBalance({ balances: earlier }).balanceCents,
    balanceAt({ ...loan, balances: earlier }, previousYearEnd),
  )
}

// En capital : ni les intérêts ni l'assurance n'y entrent.
export function repaidInYearCents(loans: readonly LoanLine[], year: number): number {
  const borrowed = loans.filter((loan) => loan.direction === "EMPRUNTE")
  return sum(
    borrowed.map((loan) =>
      Math.max(0, owedAtYearStart(loan, year) - latestBalance(loan).balanceCents),
    ),
  )
}

function computedEnd(loan: LoanLine): Date | null {
  const end = loanEnd(loan)
  return end.kind === "computed" ? end.on : null
}

export function loanIndicators(loans: readonly AdminLoan[], today: Date) {
  const owed = loans.filter(isOwedLoan)
  if (owed.length === 0) return null
  const upcoming = owed.flatMap((loan) => {
    const on = computedEnd(loan)
    return on !== null && on >= today ? [{ on, name: loan.name }] : []
  })
  return {
    ...loanFooter(owed, today),
    owedCount: owed.length,
    nextRepaid: upcoming.toSorted((a, b) => a.on.getTime() - b.on.getTime()).at(0) ?? null,
    repaidInYearCents: repaidInYearCents(loans, today.getUTCFullYear()),
  }
}

export function loanFooter(rows: readonly LoanLine[], today: Date) {
  const owed = rows.filter(isOwedLoan)
  return {
    owedCents: sum(owed.map((loan) => latestBalance(loan).balanceCents)),
    monthlyCents: owedMonthlyCents(owed, today),
  }
}

// La table ouvre sur le plus gros restant dû, les prêts soldés en bas.
export function loanRows<L extends LoanLine>(loans: readonly L[]): readonly L[] {
  return loans.toSorted((a, b) => latestBalance(b).balanceCents - latestBalance(a).balanceCents)
}

// Sans fin calculable, la suite peut grossir sans terme : la courbe s'en tient au dernier relevé.
function chartSeries(loan: LoanLine) {
  const points = projectLoan(loan)
  const last = points.at(-1)
  return last?.balanceCents === 0
    ? { points, endYear: last.on.getUTCFullYear() }
    : { points: [latestBalance(loan)], endYear: null }
}

function chartYears(first: number, endYears: readonly number[]): readonly number[] {
  // Deux années au moins : une aire ne se trace pas sur un seul point.
  const last = Math.max(first + 1, ...endYears)
  const step = Math.ceil((last - first) / BALANCE_CHART_STEPS)
  const stepped = Array.from(
    { length: Math.ceil((last - first) / step) },
    (_, index) => first + index * step,
  )
  return [...stepped, last]
}

export function balanceChartPoints(loans: readonly LoanLine[], today: Date) {
  const series = loans.filter(isOwedLoan).map(chartSeries)
  if (series.length === 0) return []
  const endYears = series.flatMap(({ endYear }) => endYear ?? [])
  return chartYears(today.getUTCFullYear(), endYears).map((year) => {
    const yearEnd = new Date(Date.UTC(year, 11, 31))
    // Un relevé n'est jamais futur : chaque suite a un point avant toute fin d'année affichée.
    const balances = series.map(({ points }) =>
      latestBalance({ balances: points.filter((point) => point.on <= yearEnd) }),
    )
    return { year, balanceCents: sum(balances.map(({ balanceCents }) => balanceCents)) }
  })
}
