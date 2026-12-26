import type { InvoiceUnit } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { sumOrNull } from "@/lib/sum"

import type { DatedRate } from "./accounting-rates"

export interface InvoiceLine {
  readonly unit: InvoiceUnit
  readonly quantity: number
  readonly dailyRate: number
  readonly vatRateBp: number | null
  readonly vatBaseCents: number | null
}

export type AppliedRate = Pick<DatedRate, "contributionRateBp" | "taxProvisionRateBp">

export type InvoiceDeductions =
  | {
      readonly kind: "computed"
      readonly contributionsCents: number
      readonly netAfterContributionsCents: number
      readonly taxProvisionCents: number
      readonly netCents: number
    }
  | { readonly kind: "rate_missing" }

export interface InvoiceAmounts {
  readonly htCents: number
  readonly hourlyRateCents: number | null
  readonly vatCents: number
  readonly ttcCents: number | null
  readonly deductions: InvoiceDeductions
}

// Ce que le client règle : TTC vide (franchise) compté au HT.
export const receivedCents = ({
  htCents,
  ttcCents,
}: Pick<InvoiceAmounts, "htCents" | "ttcCents">): number => ttcCents ?? htCents

export function hourlyRateCents(dailyRate: number): number {
  return Math.round((dailyRate * 100) / 7)
}

// Quantité en centièmes entiers : le produit flottant de 8,2 par 100 n'est pas exact.
export function htCents(line: Pick<InvoiceLine, "unit" | "quantity" | "dailyRate">): number {
  const hundredths = Math.round(line.quantity * 100)
  switch (line.unit) {
    case "JOUR":
      return hundredths * line.dailyRate
    case "HEURE":
      return Math.round((hundredths * hourlyRateCents(line.dailyRate)) / 100)
    default:
      return assertNever(line.unit)
  }
}

export function totalHtCents(
  invoices: readonly Pick<InvoiceLine, "unit" | "quantity" | "dailyRate">[],
): number | null {
  return sumOrNull(invoices.map(htCents))
}

export function vatCents(
  htCents: number,
  line: Pick<InvoiceLine, "vatRateBp" | "vatBaseCents">,
): number {
  if (line.vatRateBp === null) return 0
  return Math.round(((line.vatBaseCents ?? htCents) * line.vatRateBp) / 10000)
}

function hourlyRateFor(line: Pick<InvoiceLine, "unit" | "dailyRate">): number | null {
  switch (line.unit) {
    case "JOUR":
      return null
    case "HEURE":
      return hourlyRateCents(line.dailyRate)
    default:
      return assertNever(line.unit)
  }
}

function deductionsFor(ht: number, rate: AppliedRate | null): InvoiceDeductions {
  if (rate === null) return { kind: "rate_missing" }
  const contributionsCents = Math.round((ht * rate.contributionRateBp) / 1000000) * 100
  const netAfterContributionsCents = ht - contributionsCents
  const taxProvisionCents = Math.round((ht * rate.taxProvisionRateBp) / 10000)
  return {
    kind: "computed",
    contributionsCents,
    netAfterContributionsCents,
    taxProvisionCents,
    netCents: netAfterContributionsCents - taxProvisionCents,
  }
}

export function invoiceAmounts(line: InvoiceLine, rate: AppliedRate | null): InvoiceAmounts {
  const ht = htCents(line)
  const vat = vatCents(ht, line)
  return {
    htCents: ht,
    hourlyRateCents: hourlyRateFor(line),
    vatCents: vat,
    ttcCents: line.vatRateBp === null ? null : ht + vat,
    deductions: deductionsFor(ht, rate),
  }
}
