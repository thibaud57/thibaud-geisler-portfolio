// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, skeletonWidths } from "@/lib/admin/table-widths"

export const PLACEMENT_COLUMN_WIDTHS = {
  placement: 176,
  status: 112,
  category: 104,
  vehicle: 144,
  monthlyPayment: 112,
  value: 96,
  paidIn: 96,
  gain: 96,
  targetShare: 72,
  statementOn: 104,
  notes: 160,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export type PlacementColumnKey = keyof typeof PLACEMENT_COLUMN_WIDTHS

export const PLACEMENT_DEFAULT_COLUMNS: readonly PlacementColumnKey[] = [
  "status",
  "category",
  "monthlyPayment",
  "value",
  "paidIn",
  "gain",
  "statementOn",
]

export const placementSkeletonWidths = (): readonly number[] =>
  skeletonWidths(PLACEMENT_COLUMN_WIDTHS, ["placement"], PLACEMENT_DEFAULT_COLUMNS)

export const STATEMENT_COLUMN_WIDTHS = {
  placement: 176,
  category: 104,
  value: 104,
  paidIn: 88,
  gain: 88,
  statementOn: 104,
  report: 96,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export type StatementColumnKey = keyof typeof STATEMENT_COLUMN_WIDTHS

export const STATEMENT_DEFAULT_COLUMNS: readonly StatementColumnKey[] = [
  "category",
  "value",
  "paidIn",
  "gain",
  "statementOn",
  "report",
]

export const statementSkeletonWidths = (): readonly number[] =>
  skeletonWidths(STATEMENT_COLUMN_WIDTHS, ["placement"], STATEMENT_DEFAULT_COLUMNS)
