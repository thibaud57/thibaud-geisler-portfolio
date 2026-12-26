// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, skeletonWidths } from "@/lib/admin/table-widths"

export const BANK_ACCOUNT_COLUMN_WIDTHS = {
  account: 168,
  kind: 104,
  balance: 104,
  balanceOn: 112,
  notes: 256,
  actions: ACTIONS_COLUMN_WIDTH,
} as const

export type BankAccountColumnKey = keyof typeof BANK_ACCOUNT_COLUMN_WIDTHS

export const BANK_ACCOUNT_DEFAULT_COLUMNS: readonly BankAccountColumnKey[] = [
  "kind",
  "balance",
  "balanceOn",
  "notes",
]

export function bankAccountSkeletonWidths(): readonly number[] {
  return skeletonWidths(BANK_ACCOUNT_COLUMN_WIDTHS, ["account"], BANK_ACCOUNT_DEFAULT_COLUMNS)
}
