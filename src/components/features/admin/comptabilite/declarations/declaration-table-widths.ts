// Sans "use client" : la page serveur en tire son squelette, la table ses largeurs (lib/admin/table-widths).

import { ACTIONS_COLUMN_WIDTH } from "@/lib/admin/table-widths"

export const DECLARATION_COLUMN_WIDTHS = {
  period: 136,
  status: 112,
  year: 88,
  invoices: 144,
  purchases: 160,
  revenue: 104,
  contributionRate: 112,
  contributions: 120,
  base: 112,
  collected: 104,
  selfAssessed: 104,
  deductible: 104,
  depositsImputed: 104,
  payable: 104,
  dueOn: 104,
  declaredOn: 104,
  debitedOn: 104,
  notes: 160,
  file: 96,
} as const

export type DeclarationColumnKey = keyof typeof DECLARATION_COLUMN_WIDTHS

export const URSSAF_DEFAULT_COLUMNS: readonly DeclarationColumnKey[] = [
  "status",
  "invoices",
  "revenue",
  "contributions",
  "dueOn",
  "debitedOn",
]

export const URSSAF_SKELETON_WIDTHS: readonly number[] = [
  ...(["period", ...URSSAF_DEFAULT_COLUMNS] as const).map((key) => DECLARATION_COLUMN_WIDTHS[key]),
  ACTIONS_COLUMN_WIDTH,
]

// La période d'une TVA porte son type dessous et nomme ses acomptes : plus large qu'un mois URSSAF.
export const VAT_PERIOD_WIDTH = 176

export const VAT_DEFAULT_COLUMNS: readonly DeclarationColumnKey[] = [
  "status",
  "invoices",
  "base",
  "collected",
  "deductible",
  "payable",
  "dueOn",
]

export const VAT_SKELETON_WIDTHS: readonly number[] = [
  VAT_PERIOD_WIDTH,
  ...VAT_DEFAULT_COLUMNS.map((key) => DECLARATION_COLUMN_WIDTHS[key]),
  ACTIONS_COLUMN_WIDTH,
]
