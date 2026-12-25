import type { ExpenseUsage } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { purchaseTotals, purchaseYear } from "@/lib/comptabilite/purchase-views"
import { PURCHASE_CATEGORY_LABELS } from "@/lib/comptabilite/purchases"
import { formatEuroCents } from "@/lib/currency"
import type { ExpenseId, PurchaseId } from "@/lib/ids"
import { countOf } from "@/lib/text"
import type { AdminPurchase } from "@/server/queries/comptabilite"
import type { AdminExpense, BudgetData } from "@/server/queries/finances"

import {
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_FREQUENCIES,
  EXPENSE_FREQUENCY_LABELS,
  monthlyFromYearlyCents,
  nextChargeOn,
  totalYearlyCostCents,
  vitalMinimumCents,
} from "./expenses"

export const BUDGET_VIEWS = ["all", "perso", "pro"] as const

export type BudgetView = (typeof BUDGET_VIEWS)[number]

export interface ExpenseRow {
  readonly kind: "expense"
  readonly id: ExpenseId
  readonly expense: AdminExpense
}

// Un achat de l'année sans ligne du budget : il se lit ici et se modifie dans Achats.
export interface PurchaseRow {
  readonly kind: "purchase"
  readonly id: PurchaseId
  readonly purchase: AdminPurchase
}

export type BudgetRow = ExpenseRow | PurchaseRow

export type BudgetGroup = "expenses" | "purchases"

export const BUDGET_GROUP_LABELS: Record<BudgetGroup, string> = {
  expenses: "Dépenses",
  purchases: "Achats ponctuels",
}

const GROUP_OF_KIND: Record<BudgetRow["kind"], BudgetGroup> = {
  expense: "expenses",
  purchase: "purchases",
}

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
}

// `null` : la vue mêle les usages.
export const viewUsage = (view: BudgetView): ExpenseUsage | null => VIEW_USAGE[view]

// Le minimum vital compte les dépenses personnelles : la vue pro ne le montre pas.
export const showsVitalMinimum = (view: BudgetView): boolean => viewUsage(view) !== "PRO"

export const toExpenseRow = (expense: AdminExpense): ExpenseRow => ({
  kind: "expense",
  id: expense.id,
  expense,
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
  { expenses, purchases }: Pick<BudgetData, "expenses" | "purchases">,
  today: Date,
): readonly BudgetRow[] {
  return [...expenses.map(toExpenseRow), ...oneOffPurchases(purchases, today).map(toPurchaseRow)]
}

export const rowGroup = (row: BudgetRow): BudgetGroup => GROUP_OF_KIND[row.kind]

interface BudgetRowFacts {
  readonly name: string
  // Entreprise de la dépense ou fournisseur de l'achat.
  readonly party: string | null
  readonly usage: ExpenseUsage
  // Libellé et non valeur : les catégories d'une dépense et d'un achat ne sont pas les mêmes.
  readonly categoryLabel: string
  readonly frequency: BudgetFrequency
  readonly amountCents: number
}

// Ce que les deux natures de ligne montrent sous les mêmes colonnes et filtres.
export function rowFacts(row: BudgetRow): BudgetRowFacts {
  switch (row.kind) {
    case "expense": {
      const { name, company, usage, category, frequency, amountCents } = row.expense
      return {
        name,
        party: company?.name ?? null,
        usage,
        categoryLabel: EXPENSE_CATEGORY_LABELS[category],
        frequency,
        amountCents,
      }
    }
    case "purchase": {
      const { label, supplier, category, ttcCents } = row.purchase
      return {
        name: label,
        party: supplier,
        usage: "PRO",
        categoryLabel: PURCHASE_CATEGORY_LABELS[category],
        frequency: "PONCTUEL",
        amountCents: ttcCents,
      }
    }
    default:
      return assertNever(row)
  }
}

export const rowExpense = (row: BudgetRow): AdminExpense | null =>
  row.kind === "expense" ? row.expense : null

// Les totaux et les indicateurs ne lisent que les dépenses : un achat ponctuel n'y entre pas.
export const expensesOf = (rows: readonly BudgetRow[]) =>
  rows.flatMap((row) => rowExpense(row) ?? [])

export function viewRows(view: BudgetView, rows: readonly BudgetRow[]): readonly BudgetRow[] {
  const usage = viewUsage(view)
  return usage === null ? rows : rows.filter((row) => rowFacts(row).usage === usage)
}

export function budgetTotals(rows: readonly BudgetRow[], today: Date) {
  const yearlyCents = totalYearlyCostCents(expensesOf(rows), today)
  return { monthlyCents: monthlyFromYearlyCents(yearlyCents), yearlyCents }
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
    case "expenses": {
      const { monthlyCents } = budgetTotals(rows, today)
      return `${countOf(rows.length, "ligne")} · ${formatEuroCents(monthlyCents)} par mois`
    }
    default:
      return assertNever(group)
  }
}

function earliestCharge(expenses: readonly AdminExpense[], today: Date) {
  const charges = expenses.flatMap((expense) => {
    const on = nextChargeOn(expense, today)
    return on === null ? [] : [{ on, name: expense.name, amountCents: expense.amountCents }]
  })
  return charges.toSorted((a, b) => a.on.getTime() - b.on.getTime()).at(0) ?? null
}

export function budgetIndicators(view: BudgetView, rows: readonly BudgetRow[], today: Date) {
  const shown = viewRows(view, rows)
  const expenses = expensesOf(shown)
  return {
    ...budgetTotals(shown, today),
    vitalCents: showsVitalMinimum(view) ? vitalMinimumCents(expenses, today) : null,
    next: earliestCharge(expenses, today),
  }
}
