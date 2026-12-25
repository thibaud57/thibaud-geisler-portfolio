// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, skeletonWidths } from "@/lib/admin/table-widths"

export const LOAN_COLUMN_WIDTHS = {
  loan: 192,
  status: 112,
  kind: 136,
  capital: 96,
  balance: 120,
  payment: 120,
  rate: 72,
  repaid: 120,
  startedOn: 88,
  end: 88,
  notes: 160,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export type LoanColumnKey = keyof typeof LOAN_COLUMN_WIDTHS

export const LOAN_DEFAULT_COLUMNS: readonly LoanColumnKey[] = [
  "status",
  "kind",
  "balance",
  "payment",
  "rate",
  "repaid",
  "end",
]

export const loanSkeletonWidths = (): readonly number[] =>
  skeletonWidths(LOAN_COLUMN_WIDTHS, ["loan"], LOAN_DEFAULT_COLUMNS)
