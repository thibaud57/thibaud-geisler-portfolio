import type { ExpenseUsage } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { purchaseTotals, purchaseYear } from "@/lib/comptabilite/purchase-views"
import { PURCHASE_CATEGORY_LABELS } from "@/lib/comptabilite/purchases"
import { formatEuroCents } from "@/lib/currency"
import { formatMonthYear } from "@/lib/date-time"
import type { ExpenseId, LoanId, PlacementId, PurchaseId } from "@/lib/ids"
import { keysOf } from "@/lib/keys-of"
import { sum } from "@/lib/sum"
import { countOf } from "@/lib/text"
import type { AdminPurchase } from "@/server/queries/comptabilite"
import type { AdminExpense, AdminLoan, AdminPlacement, BudgetData } from "@/server/queries/finances"

import {
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_FREQUENCIES,
  EXPENSE_FREQUENCY_LABELS,
  monthlyFromYearlyCents,
  nextChargeOn,
  OCCURRENCES_PER_YEAR,
  vitalMinimumCents,
  yearlyCostCents,
  type ExpenseLine,
} from "./expenses"
import {
  currentPaymentCents,
  isOwedLoan,
  LOAN_STATUS_LABELS,
  loanCounterparty,
  loanResumesOn,
  loanStatus,
  nextLoanChargeOn,
  owedMonthlyCents,
  type LoanLine,
} from "./loans"
import { isFed, nextPaymentOn } from "./placements"

export const BUDGET_VIEWS = ["all", "perso", "pro", "prets", "versements"] as const

export type BudgetView = (typeof BUDGET_VIEWS)[number]

export interface ExpenseRow {
  readonly kind: "expense"
  readonly id: ExpenseId
  readonly expense: AdminExpense
}

// Un emprunt non soldé : il se lit ici et se modifie dans Dettes.
export interface LoanRow {
  readonly kind: "loan"
  readonly id: LoanId
  readonly loan: AdminLoan
}

// Un placement alimenté : il se lit ici et se modifie dans Investissement.
export interface PaymentRow {
  readonly kind: "payment"
  readonly id: PlacementId
  readonly placement: AdminPlacement
}

// Un achat de l'année sans ligne du budget : il se lit ici et se modifie dans Achats.
export interface PurchaseRow {
  readonly kind: "purchase"
  readonly id: PurchaseId
  readonly purchase: AdminPurchase
}

export type BudgetRow = ExpenseRow | LoanRow | PaymentRow | PurchaseRow

export type BudgetGroup = "expenses" | "loans" | "payments" | "purchases"

// Dans l'ordre d'affichage des groupes.
export const BUDGET_GROUP_LABELS: Record<BudgetGroup, string> = {
  expenses: "Dépenses",
  loans: "Prêts",
  payments: "Versements",
  purchases: "Achats ponctuels",
}

const GROUP_OF_KIND: Record<BudgetRow["kind"], BudgetGroup> = {
  expense: "expenses",
  loan: "loans",
  payment: "payments",
  purchase: "purchases",
}

// Ce qu'on compte dans le détail du coût par mois.
const GROUP_NOUNS: Record<BudgetGroup, string> = {
  expenses: "dépenses",
  loans: "prêts",
  payments: "versements",
  purchases: "achats",
}

export const LOAN_ROW_CATEGORY_LABEL = "Prêt"
export const PAYMENT_ROW_CATEGORY_LABEL = "Placement"

// « Ponctuel » n'est pas une fréquence de dépense : seul un achat le porte.
export const BUDGET_FREQUENCIES = [...EXPENSE_FREQUENCIES, "PONCTUEL"] as const

type BudgetFrequency = (typeof BUDGET_FREQUENCIES)[number]

export const BUDGET_FREQUENCY_LABELS: Record<BudgetFrequency, string> = {
  ...EXPENSE_FREQUENCY_LABELS,
  PONCTUEL: "Ponctuel",
}

const VIEW_USAGE: Record<BudgetView, ExpenseUsage | null> = {
  all: null,
  perso: "PERSO",
  pro: "PRO",
  prets: "PERSO",
  versements: "PERSO",
}

// La seule nature de ligne d'une vue ; `null` : la vue les mêle.
const VIEW_KIND: Record<BudgetView, BudgetRow["kind"] | null> = {
  all: null,
  perso: null,
  pro: null,
  prets: "loan",
  versements: "payment",
}

// `null` : la vue mêle les usages.
export const viewUsage = (view: BudgetView): ExpenseUsage | null => VIEW_USAGE[view]

// Le minimum vital compte les dépenses personnelles et les prêts, sans les versements : seules les vues Tout et Perso le montrent.
export const showsVitalMinimum = (view: BudgetView): boolean => view === "all" || view === "perso"

// Une vue d'une seule nature de ligne n'a qu'un groupe : elle s'en passe.
export const showsGroups = (view: BudgetView): boolean => VIEW_KIND[view] === null

export const toExpenseRow = (expense: AdminExpense): ExpenseRow => ({
  kind: "expense",
  id: expense.id,
  expense,
})

export const toLoanRow = (loan: AdminLoan): LoanRow => ({ kind: "loan", id: loan.id, loan })

export const toPaymentRow = (placement: AdminPlacement): PaymentRow => ({
  kind: "payment",
  id: placement.id,
  placement,
})

export const toPurchaseRow = (purchase: AdminPurchase): PurchaseRow => ({
  kind: "purchase",
  id: purchase.id,
  purchase,
})

export function oneOffPurchases(
  purchases: readonly AdminPurchase[],
  today: Date,
): readonly AdminPurchase[] {
  const year = today.getUTCFullYear()
  return purchases.filter(
    (purchase) => purchase.expense === null && purchaseYear(purchase) === year,
  )
}

export function budgetRows(
  {
    expenses,
    loans,
    placements,
    purchases,
  }: Pick<BudgetData, "expenses" | "loans" | "placements" | "purchases">,
  today: Date,
): readonly BudgetRow[] {
  return [
    ...expenses.map(toExpenseRow),
    ...loans.filter(isOwedLoan).map(toLoanRow),
    ...placements.filter(isFed).map(toPaymentRow),
    ...oneOffPurchases(purchases, today).map(toPurchaseRow),
  ]
}

export const rowGroup = (row: BudgetRow): BudgetGroup => GROUP_OF_KIND[row.kind]

interface BudgetRowFacts {
  readonly name: string
  // Entreprise de la dépense, prêteur du prêt, établissement du placement ou fournisseur de l'achat.
  readonly party: string | null
  readonly usage: ExpenseUsage
  // Libellé et non valeur : les catégories d'une dépense et d'un achat ne sont pas les mêmes.
  readonly categoryLabel: string
  readonly frequency: BudgetFrequency
}

// Ce que les natures de ligne montrent sous les mêmes colonnes et filtres.
export function rowFacts(row: BudgetRow): BudgetRowFacts {
  switch (row.kind) {
    case "expense": {
      const { name, company, usage, category, frequency } = row.expense
      return {
        name,
        party: company?.name ?? null,
        usage,
        categoryLabel: EXPENSE_CATEGORY_LABELS[category],
        frequency,
      }
    }
    case "loan":
      return {
        name: row.loan.name,
        party: loanCounterparty(row.loan),
        usage: "PERSO",
        categoryLabel: LOAN_ROW_CATEGORY_LABEL,
        frequency: "MENSUEL",
      }
    case "payment":
      return {
        name: row.placement.name,
        party: row.placement.company.name,
        usage: "PERSO",
        categoryLabel: PAYMENT_ROW_CATEGORY_LABEL,
        frequency: "MENSUEL",
      }
    case "purchase": {
      const { label, supplier, category } = row.purchase
      return {
        name: label,
        party: supplier,
        usage: "PRO",
        categoryLabel: PURCHASE_CATEGORY_LABELS[category],
        frequency: "PONCTUEL",
      }
    }
    default:
      return assertNever(row)
  }
}

export const rowExpense = (row: BudgetRow): AdminExpense | null =>
  row.kind === "expense" ? row.expense : null

export const expensesOf = (rows: readonly BudgetRow[]) =>
  rows.flatMap((row) => rowExpense(row) ?? [])

const loansOf = (rows: readonly BudgetRow[]) =>
  rows.flatMap((row) => (row.kind === "loan" ? [row.loan] : []))

export function loanRowSubtitle(loan: AdminLoan, today: Date): string {
  if (loanStatus(loan, today) !== "SUSPENDU") return loanCounterparty(loan)
  const on = loanResumesOn(loan, today)
  return on === null ? LOAN_STATUS_LABELS.SUSPENDU : `Reprend en ${formatMonthYear(on)}`
}

// Un achat ne se prélève pas, un prêt se prélève depuis son début, un versement n'en date aucun.
export function rowFirstChargeOn(row: BudgetRow): Date | null {
  switch (row.kind) {
    case "expense":
      return row.expense.firstChargeOn
    case "loan":
      return row.loan.startedOn
    case "payment":
    case "purchase":
      return null
    default:
      return assertNever(row)
  }
}

export function rowAmountCents(row: BudgetRow, today: Date): number {
  switch (row.kind) {
    case "expense":
      return row.expense.amountCents
    case "loan":
      return currentPaymentCents(row.loan, today)
    case "payment":
      return row.placement.monthlyPaymentCents
    case "purchase":
      return row.purchase.ttcCents
    default:
      return assertNever(row)
  }
}

// `null` : une dépense terminée n'a plus de coût, un achat ponctuel n'en a pas de récurrent.
export function rowYearlyCents(row: BudgetRow, today: Date): number | null {
  switch (row.kind) {
    case "expense":
      return yearlyCostCents(row.expense, today)
    case "loan":
    case "payment":
      return rowAmountCents(row, today) * OCCURRENCES_PER_YEAR.MENSUEL
    case "purchase":
      return null
    default:
      return assertNever(row)
  }
}

export function rowMonthlyCents(row: BudgetRow, today: Date): number | null {
  const yearly = rowYearlyCents(row, today)
  return yearly === null ? null : monthlyFromYearlyCents(yearly)
}

// Le prochain prélèvement et ce qui sera prélevé ce jour-là, qui n'est pas toujours le montant du moment.
export function rowCharge(row: BudgetRow, today: Date) {
  switch (row.kind) {
    case "expense": {
      const on = nextChargeOn(row.expense, today)
      return on === null ? null : { on, amountCents: row.expense.amountCents }
    }
    case "loan": {
      const on = nextLoanChargeOn(row.loan, today)
      return on === null ? null : { on, amountCents: currentPaymentCents(row.loan, on) }
    }
    case "payment": {
      const on = nextPaymentOn(row.placement, today)
      return on === null ? null : { on, amountCents: row.placement.monthlyPaymentCents }
    }
    case "purchase":
      return null
    default:
      return assertNever(row)
  }
}

export function viewRows(view: BudgetView, rows: readonly BudgetRow[]): readonly BudgetRow[] {
  const kind = VIEW_KIND[view]
  if (kind !== null) return rows.filter((row) => row.kind === kind)
  const usage = viewUsage(view)
  return usage === null ? rows : rows.filter((row) => rowFacts(row).usage === usage)
}

// Arrondi une seule fois, sur le total de l'année.
export function budgetTotals(rows: readonly BudgetRow[], today: Date) {
  const yearlyCents = sum(rows.map((row) => rowYearlyCents(row, today) ?? 0))
  return { monthlyCents: monthlyFromYearlyCents(yearlyCents), yearlyCents }
}

// Les mensualités sont en centimes entiers : les ajouter n'arrondit pas une seconde fois.
export function budgetVitalCents(
  expenses: readonly ExpenseLine[],
  loans: readonly LoanLine[],
  today: Date,
): number {
  return vitalMinimumCents(expenses, today) + owedMonthlyCents(loans, today)
}

export function monthlyBreakdown(rows: readonly BudgetRow[], today: Date): string | null {
  const parts = keysOf(BUDGET_GROUP_LABELS).flatMap((group) => {
    const members = rows.filter((row) => rowGroup(row) === group)
    const { monthlyCents } = budgetTotals(members, today)
    return monthlyCents ? [`${formatEuroCents(monthlyCents)} de ${GROUP_NOUNS[group]}`] : []
  })
  return parts.length > 1 ? parts.join(", ") : null
}

// Un groupe ne porte qu'une nature de ligne, celle de sa première.
export function groupMeta(rows: readonly BudgetRow[], today: Date): string {
  const [first] = rows
  const group = first ? rowGroup(first) : "expenses"
  switch (group) {
    case "purchases": {
      const purchases = rows.flatMap((row) => (row.kind === "purchase" ? [row.purchase] : []))
      const { ttcCents } = purchaseTotals(purchases)
      return `${countOf(purchases.length, "achat")} · ${formatEuroCents(ttcCents)} TTC en ${today.getUTCFullYear()}, hors coût mensuel`
    }
    case "expenses":
    case "loans":
    case "payments": {
      const { monthlyCents } = budgetTotals(rows, today)
      return `${countOf(rows.length, "ligne")} · ${formatEuroCents(monthlyCents)} par mois`
    }
    default:
      return assertNever(group)
  }
}

function earliestCharge(rows: readonly BudgetRow[], today: Date) {
  const charges = rows.flatMap((row) => {
    const charge = rowCharge(row, today)
    return charge === null
      ? []
      : [{ on: charge.on, name: rowFacts(row).name, amountCents: charge.amountCents }]
  })
  return charges.toSorted((a, b) => a.on.getTime() - b.on.getTime()).at(0) ?? null
}

export function budgetIndicators(view: BudgetView, rows: readonly BudgetRow[], today: Date) {
  const shown = viewRows(view, rows)
  return {
    ...budgetTotals(shown, today),
    vitalCents: showsVitalMinimum(view)
      ? budgetVitalCents(expensesOf(shown), loansOf(shown), today)
      : null,
    next: earliestCharge(shown, today),
  }
}
