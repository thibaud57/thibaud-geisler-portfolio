import "server-only"

import type { LoanDocument } from "@/generated/prisma/client"
import type { RateWithCeiling } from "@/lib/comptabilite/accounting-rates"
import { dateColumnIsoDay } from "@/lib/date-time"
import { monthlyCostCents, nextChargeOn, yearlyCostCents } from "@/lib/finances/expenses"
import { loanEnd } from "@/lib/finances/loan-projection"
import {
  LOAN_PHASE_NATURE_LABELS,
  shownPaymentCents,
  type LoanBalanceLine,
  type LoanPhaseLine,
} from "@/lib/finances/loans"
import { statementRows } from "@/lib/finances/placement-views"
import { nextPaymentOn, yearFigures } from "@/lib/finances/placements"
import { scenarioFigures } from "@/lib/finances/scenarios"
import { withDays } from "@/server/mcp/day-fields"
import { fromHundredths, fromNullableHundredths } from "@/server/mcp/hundredths"
import type {
  AdminBankAccount,
  AdminExpense,
  AdminLoan,
  AdminPlacement,
} from "@/server/queries/finances"
import type { AdminForecastScenario } from "@/server/queries/forecast"

// Ce que les outils rendent : montants en euros, jours en AAAA-MM-JJ, jamais la clé de fichier ni la version de l'écran.

export function expenseSummaryView(expense: AdminExpense, today: Date) {
  const { company } = expense
  return {
    ...withDays(
      {
        id: expense.id,
        name: expense.name,
        usage: expense.usage,
        category: expense.category,
        frequency: expense.frequency,
        firstChargeOn: expense.firstChargeOn,
        endsOn: expense.endsOn,
        nextChargeOn: nextChargeOn(expense, today),
      },
      ["firstChargeOn", "endsOn", "nextChargeOn"],
    ),
    company: company && { id: company.id, name: company.name },
    amount: fromHundredths(expense.amountCents),
    monthlyCost: fromNullableHundredths(monthlyCostCents(expense, today)),
    yearlyCost: fromNullableHundredths(yearlyCostCents(expense, today)),
  }
}

export const expenseView = (expense: AdminExpense, today: Date) => ({
  ...expenseSummaryView(expense, today),
  notes: expense.notes,
})

export const bankAccountView = ({
  id,
  name,
  company,
  kind,
  balanceCents,
  balanceOn,
  notes,
}: AdminBankAccount) => ({
  ...withDays({ balanceOn }, ["balanceOn"]),
  id,
  name,
  company: { id: company.id, name: company.name },
  kind,
  balance: fromHundredths(balanceCents),
  notes,
})

export const scenarioSummaryView = ({
  id,
  name,
  daysPerWeek,
  dailyRate,
  workingDays,
  leaveDays,
  notes,
}: AdminForecastScenario) => ({
  id,
  name,
  daysPerWeek,
  dailyRate,
  workingDays,
  leaveDays,
  notes,
})

export function scenarioView(
  scenario: AdminForecastScenario,
  rates: readonly RateWithCeiling[],
  today: Date,
) {
  const { year, days, revenueCents, levies } = scenarioFigures(scenario, rates, today)
  return {
    ...scenarioSummaryView(scenario),
    year,
    days,
    revenue: fromHundredths(revenueCents),
    contributions: levies && fromHundredths(levies.contributionsCents),
    tax: levies && fromHundredths(levies.taxCents),
    net: levies && fromHundredths(levies.netCents),
  }
}

interface ChildRow {
  readonly id: string
  readonly parentId: string
  readonly parentName: string
}

// Les enfants lus avec leur parent prennent la forme de leur fiche lue seule.
export const childrenOf = <C>(
  { id, name }: { readonly id: string; readonly name: string },
  children: readonly C[],
) => children.map((child) => ({ ...child, parentId: id, parentName: name }))

const childLabel = (parentName: string, child: string): string => `${parentName} · ${child}`

export const statementLabel = ({ parentName, on }: { parentName: string; on: Date }) =>
  childLabel(parentName, dateColumnIsoDay(on))

export const loanBalanceLabel = statementLabel

export const loanPhaseLabel = ({
  parentName,
  nature,
  startsOn,
}: Pick<ChildRow, "parentName"> & Pick<LoanPhaseLine, "nature" | "startsOn">) =>
  childLabel(parentName, `${LOAN_PHASE_NATURE_LABELS[nature]} du ${dateColumnIsoDay(startsOn)}`)

export const loanDocumentLabel = ({
  parentName,
  fileName,
}: Pick<ChildRow, "parentName"> & Pick<LoanDocument, "fileName">) =>
  childLabel(parentName, fileName)

export function loanPhaseView({
  id,
  parentId,
  parentName,
  nature,
  startsOn,
  endsOn,
  rateBp,
  paymentCents,
  insuranceCents,
}: ChildRow & LoanPhaseLine) {
  return {
    ...withDays({ startsOn, endsOn }, ["startsOn", "endsOn"]),
    id,
    label: loanPhaseLabel({ parentName, nature, startsOn }),
    loanId: parentId,
    nature,
    rate: fromHundredths(rateBp),
    payment: fromHundredths(paymentCents),
    insurance: fromHundredths(insuranceCents),
  }
}

export function loanBalanceView({
  id,
  parentId,
  parentName,
  on,
  balanceCents,
}: ChildRow & LoanBalanceLine) {
  return {
    ...withDays({ on }, ["on"]),
    id,
    label: loanBalanceLabel({ parentName, on }),
    loanId: parentId,
    balance: fromHundredths(balanceCents),
  }
}

export const loanDocumentView = ({
  id,
  parentId,
  parentName,
  fileName,
  size,
}: ChildRow & Pick<LoanDocument, "fileName" | "size">) => ({
  id,
  label: loanDocumentLabel({ parentName, fileName }),
  loanId: parentId,
  name: fileName,
  size,
})

export function loanSummaryView(loan: AdminLoan, today: Date) {
  const { company } = loan
  const end = loanEnd(loan)
  const payment = shownPaymentCents(loan, today)
  return {
    ...withDays(
      {
        id: loan.id,
        name: loan.name,
        kind: loan.kind,
        direction: loan.direction,
        startedOn: loan.startedOn,
        projectedEndOn: end.kind === "unknown" ? null : end.on,
      },
      ["startedOn", "projectedEndOn"],
    ),
    company: company && { id: company.id, name: company.name },
    counterpartyName: loan.counterpartyName,
    capital: fromHundredths(loan.capitalCents),
    chargeDay: loan.chargeDay,
    currentPayment: fromNullableHundredths(payment),
  }
}

export const loanView = (loan: AdminLoan, today: Date) => ({
  ...loanSummaryView(loan, today),
  notes: loan.notes,
  phases: childrenOf(loan, loan.phases).map(loanPhaseView),
  balances: childrenOf(loan, loan.balances).map(loanBalanceView),
  documents: childrenOf(loan, loan.documents).map(loanDocumentView),
})

// Le gain d'un relevé se lit contre le précédent : sa vue demande tous ceux du placement.
export const statementViews = (placement: AdminPlacement) =>
  statementRows([placement]).map(({ statement, paidInCents, gain }) => ({
    ...withDays({ on: statement.on }, ["on"]),
    id: statement.id,
    label: statementLabel({ parentName: placement.name, on: statement.on }),
    placementId: placement.id,
    value: fromHundredths(statement.valueCents),
    paidIn: fromNullableHundredths(paidInCents),
    gain: gain.kind === "known" ? fromHundredths(gain.cents) : null,
    hasReport: statement.file !== null,
  }))

// Les relevés vont du plus récent au plus ancien : le premier de chaque année en porte la valeur.
function yearViews({ statements }: AdminPlacement) {
  const closings = statements.filter(
    ({ on }, index) => statements[index - 1]?.on.getUTCFullYear() !== on.getUTCFullYear(),
  )
  return closings.flatMap(({ on, valueCents }) => {
    const year = on.getUTCFullYear()
    const figures = yearFigures({ statements }, year)
    if (figures.kind === "empty") return []
    return {
      year,
      value: fromHundredths(valueCents),
      paidIn: fromNullableHundredths(figures.paidInCents),
      gain: figures.kind === "known" ? fromHundredths(figures.gainCents) : null,
    }
  })
}

export function placementSummaryView(placement: AdminPlacement, today: Date) {
  const { company } = placement
  return {
    ...withDays({ nextPaymentOn: nextPaymentOn(placement, today) }, ["nextPaymentOn"]),
    id: placement.id,
    name: placement.name,
    company: { id: company.id, name: company.name },
    category: placement.category,
    vehicle: placement.vehicle,
    monthlyPayment: fromHundredths(placement.monthlyPaymentCents),
    paymentDay: placement.paymentDay,
    targetShare: placement.targetShare,
    status: placement.status,
  }
}

export const placementView = (placement: AdminPlacement, today: Date) => ({
  ...placementSummaryView(placement, today),
  notes: placement.notes,
  statements: statementViews(placement),
  years: yearViews(placement),
})
