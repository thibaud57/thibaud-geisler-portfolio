// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, columnsWithout, skeletonWidths } from "@/lib/admin/table-widths"
import type { BudgetView } from "@/lib/finances/budget-views"
import { isOneOf } from "@/lib/is-one-of"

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

// Ce que la vue rendrait constant n'y a ni colonne ni filtre.
const CONSTANT_COLUMNS: Record<BudgetView, readonly BudgetColumnKey[]> = {
  all: [],
  perso: ["usage"],
  pro: ["usage"],
  prets: ["usage", "category", "frequency", "endsOn", "notes"],
  versements: ["usage", "category", "frequency", "firstChargeOn", "endsOn", "notes"],
}

export const hasBudgetColumn = (view: BudgetView, key: string): boolean =>
  !isOneOf(CONSTANT_COLUMNS[view], key)

export function budgetDefaultVisibleColumns(view: BudgetView): readonly BudgetColumnKey[] {
  return columnsWithout(DEFAULT_COLUMNS, ...CONSTANT_COLUMNS[view])
}

export function budgetSkeletonWidths(view: BudgetView): readonly number[] {
  return skeletonWidths(BUDGET_COLUMN_WIDTHS, ["expense"], budgetDefaultVisibleColumns(view))
}
