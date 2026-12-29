// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH } from "@/lib/admin/table-widths"

export const PURCHASE_COLUMN_WIDTHS = {
  purchase: 216,
  status: 144,
  category: 112,
  year: 88,
  vatDeclaration: 120,
  budgetLine: 208,
  ht: 104,
  vat: 96,
  ttc: 104,
  professionalShare: 120,
  recoverable: 120,
  issuedOn: 104,
  paidOn: 104,
  invoiceNumber: 112,
  notes: 160,
  file: 88,
} as const

export type PurchaseColumnKey = keyof typeof PURCHASE_COLUMN_WIDTHS

export const PURCHASE_DEFAULT_COLUMNS: readonly PurchaseColumnKey[] = [
  "status",
  "category",
  "vatDeclaration",
  "ht",
  "vat",
  "ttc",
  "recoverable",
  "issuedOn",
]

export function purchaseSkeletonWidths(): readonly number[] {
  const keys = ["purchase" as const, ...PURCHASE_DEFAULT_COLUMNS]
  return [...keys.map((key) => PURCHASE_COLUMN_WIDTHS[key]), ACTIONS_COLUMN_WIDTH]
}
