import { tz } from "@date-fns/tz"
import { addDays } from "date-fns"

import type { InvoiceUnit } from "@/generated/prisma/client"
import { dateColumnIsoDay } from "@/lib/date-time"

export type InvoiceStatus = "PAYEE" | "EN_ATTENTE" | "EN_RETARD"

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  PAYEE: "Payée",
  EN_ATTENTE: "En attente de paiement",
  EN_RETARD: "En retard",
}

export const INVOICE_UNIT_LABELS: Record<InvoiceUnit, string> = {
  JOUR: "Jour",
  HEURE: "Heure",
}

export const INVOICE_FIELD_LABELS = {
  number: "N° de facture",
  contractor: "Facturé à",
  client: "Client final",
  month: "Mois",
  year: "Année",
  status: "Statut",
  unit: "Unité",
  quantity: "Quantité",
  dailyRate: "TJM",
  ht: "Total HT",
  vatRate: "Taux de TVA",
  vatBase: "Base HT soumise à TVA",
  vat: "TVA",
  ttc: "TTC",
  contributionRate: "Taux de cotisations",
  contributions: "Cotisations",
  netAfterContributions: "Net après cotisations",
  taxProvision: "Provision",
  net: "Net réel",
  issuedOn: "Émission",
  dueOn: "Échéance",
  paidOn: "Paiement",
  notes: "Notes",
  file: "PDF",
} as const

const INVOICE_PAYMENT_TERM_DAYS = 30

export function invoiceDueOn(issuedOn: Date): Date {
  return new Date(addDays(issuedOn, INVOICE_PAYMENT_TERM_DAYS, { in: tz("UTC") }).getTime())
}

export function invoiceStatus(
  invoice: { readonly issuedOn: Date; readonly paidOn: Date | null },
  today: Date,
): InvoiceStatus {
  if (invoice.paidOn !== null) return "PAYEE"
  return today > invoiceDueOn(invoice.issuedOn) ? "EN_RETARD" : "EN_ATTENTE"
}

export type InvoiceNumberCheck =
  | { readonly ok: true; readonly rank: number }
  | { readonly ok: false; readonly code: "number_invalid" | "number_month_mismatch" }

const INVOICE_NUMBER = /^F(\d{4})(\d{2})-([1-9]\d{0,3})$/

function parseInvoiceNumber(number: string): { month: string; rank: number } | null {
  const match = INVOICE_NUMBER.exec(number)
  return match ? { month: `${match[1]}-${match[2]}`, rank: Number(match[3]) } : null
}

export function checkInvoiceNumber(number: string, issuedOn: Date): InvoiceNumberCheck {
  const parsed = parseInvoiceNumber(number)
  if (parsed === null) return { ok: false, code: "number_invalid" }
  if (parsed.month !== dateColumnIsoDay(issuedOn).slice(0, 7)) {
    return { ok: false, code: "number_month_mismatch" }
  }
  return { ok: true, rank: parsed.rank }
}

export function invoiceNumberRank(number: string): number | null {
  return parseInvoiceNumber(number)?.rank ?? null
}

// Le rang est un compteur global : un trou se cherche depuis 1, sur tout l'historique.
export function missingInvoiceRanks(ranks: readonly number[]): number[] {
  const known = new Set(ranks)
  return Array.from({ length: Math.max(0, ...ranks) }, (_, index) => index + 1).filter(
    (rank) => !known.has(rank),
  )
}

export interface AmountPair {
  readonly htCents: number
  readonly ttcCents: number
}

export interface InvoiceTotals {
  readonly billed: AmountPair
  readonly collected: AmountPair
  readonly pending: AmountPair
}

interface TotalledInvoice {
  readonly paidOn: Date | null
  readonly htCents: number
  readonly ttcCents: number | null
}

// TTC vide (franchise) compté au HT : c'est la somme réellement reçue.
function sumAmounts(invoices: readonly TotalledInvoice[]): AmountPair {
  return invoices.reduce<AmountPair>(
    (total, invoice) => ({
      htCents: total.htCents + invoice.htCents,
      ttcCents: total.ttcCents + (invoice.ttcCents ?? invoice.htCents),
    }),
    { htCents: 0, ttcCents: 0 },
  )
}

export function invoiceTotals(invoices: readonly TotalledInvoice[]): InvoiceTotals {
  return {
    billed: sumAmounts(invoices),
    collected: sumAmounts(invoices.filter((invoice) => invoice.paidOn !== null)),
    pending: sumAmounts(invoices.filter((invoice) => invoice.paidOn === null)),
  }
}

export function invoiceDefaultsFor(
  report: { readonly workedDays: number },
  phase: { readonly dailyRate: number },
): { readonly unit: "JOUR"; readonly quantity: number; readonly dailyRate: number } {
  return { unit: "JOUR", quantity: report.workedDays, dailyRate: phase.dailyRate }
}
