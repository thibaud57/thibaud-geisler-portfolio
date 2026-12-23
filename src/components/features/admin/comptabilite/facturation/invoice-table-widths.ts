// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH, columnsWithout } from "@/lib/admin/table-widths"
import type { InvoiceView } from "@/lib/comptabilite/invoice-views"

export const INVOICE_COLUMN_WIDTHS = {
  number: 120,
  mission: 160,
  month: 88,
  year: 88,
  status: 112,
  unit: 56,
  quantity: 96,
  dailyRate: 72,
  ht: 104,
  vatRate: 88,
  vat: 96,
  ttc: 104,
  contributionRate: 112,
  contributions: 120,
  netAfterContributions: 112,
  taxProvision: 104,
  net: 104,
  issuedOn: 104,
  dueOn: 104,
  paidOn: 104,
  notes: 160,
  file: 72,
} as const

export type InvoiceColumnKey = keyof typeof INVOICE_COLUMN_WIDTHS

const DEFAULT_COLUMNS: readonly InvoiceColumnKey[] = [
  "mission",
  "status",
  "quantity",
  "dailyRate",
  "ht",
  "vat",
  "ttc",
  "contributions",
  "net",
  "dueOn",
  "paidOn",
]

export function invoiceDefaultVisibleColumns(
  view: InvoiceView,
  vatLiable: boolean,
): readonly InvoiceColumnKey[] {
  // En attente : aucune facture n'est payée. En franchise : TVA et TTC n'auraient que des tirets.
  return columnsWithout(
    DEFAULT_COLUMNS,
    ...(view === "en-attente" ? (["paidOn"] as const) : []),
    ...(vatLiable ? [] : (["vat", "ttc"] as const)),
  )
}

// Le squelette précède la lecture de l'assujettissement : il suit la franchise.
export function invoiceSkeletonWidths(view: InvoiceView): readonly number[] {
  const keys = ["number" as const, ...invoiceDefaultVisibleColumns(view, false)]
  return [...keys.map((key) => INVOICE_COLUMN_WIDTHS[key]), ACTIONS_COLUMN_WIDTH]
}
