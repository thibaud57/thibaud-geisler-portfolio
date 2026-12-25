// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, columnsWithout, skeletonWidths } from "@/lib/admin/table-widths"
import { viewUsage, type BudgetView } from "@/lib/finances/budget-views"

export const BUDGET_COLUMN_WIDTHS = {
  expense: 224,
  usage: 88,
  category: 128,
  frequency: 120,
  amount: 96,
  monthly: 96,
  yearly: 88,
  nextCharge: 120,
  firstChargeOn: 104,
  endsOn: 96,
  notes: 160,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export type BudgetColumnKey = keyof typeof BUDGET_COLUMN_WIDTHS

const DEFAULT_COLUMNS: readonly BudgetColumnKey[] = [
  "usage",
  "category",
  "frequency",
  "amount",
  "monthly",
  "yearly",
  "nextCharge",
]

export function budgetDefaultVisibleColumns(view: BudgetView): readonly BudgetColumnKey[] {
  // Une vue filtrée sur un usage le rendrait constant.
  return viewUsage(view) === null ? DEFAULT_COLUMNS : columnsWithout(DEFAULT_COLUMNS, "usage")
}

export function budgetSkeletonWidths(view: BudgetView): readonly number[] {
  return skeletonWidths(BUDGET_COLUMN_WIDTHS, ["expense"], budgetDefaultVisibleColumns(view))
}
