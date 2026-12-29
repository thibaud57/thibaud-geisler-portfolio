import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { rateAt, type DatedRate } from "@/lib/comptabilite/accounting-rates"
import {
  exerciseDepositsCents,
  urssafAmounts,
  vatAmounts,
  vatInvoicesOf,
  type StoredVatPeriod,
  type UrssafAmounts,
  type VatAmounts,
  type VatInvoiceLine,
  type VatPeriodKey,
  type VatRegimeTimeline,
} from "@/lib/comptabilite/declarations"
import { invoiceAmounts, type InvoiceAmounts } from "@/lib/comptabilite/invoice-amounts"
import {
  purchaseVatOf,
  type PurchaseVat,
  type VatPurchase,
} from "@/lib/comptabilite/purchase-periods"
import { invoiceIdSchema, purchaseIdSchema, type InvoiceId } from "@/lib/ids"
import { dayInPeriod, monthBounds } from "@/lib/missions/phases"
import { prisma } from "@/lib/prisma"
import { PUBLISHER_SLUG } from "@/server/queries/legal"

export interface InvoiceRef {
  readonly id: InvoiceId
  readonly number: string
}

export interface PaidInvoice extends InvoiceRef, VatInvoiceLine {}

interface InvoiceToPay {
  readonly id: string
  readonly number: string
  readonly paidOn: Date | null
  readonly vatRateBp: number | null
  readonly vatBaseCents: number | null
  readonly amounts: Pick<InvoiceAmounts, "htCents" | "vatCents">
}

// Les factures encaissées, par date de paiement puis id : l'ordre dans lequel une période les liste.
export function toPaidInvoices(invoices: readonly InvoiceToPay[]): PaidInvoice[] {
  return invoices
    .flatMap(({ id, number, paidOn, vatRateBp, vatBaseCents, amounts }) => {
      if (paidOn === null) return []
      const { htCents, vatCents } = amounts
      return [
        {
          id: invoiceIdSchema.parse(id),
          number,
          paidOn,
          vatRateBp,
          vatBaseCents,
          htCents,
          vatCents,
        },
      ]
    })
    .toSorted((a, b) => a.paidOn.getTime() - b.paidOn.getTime() || a.id.localeCompare(b.id))
}

// Lues une fois : toutes les périodes se calculent ensuite en mémoire.
export async function readPaidInvoices(
  client: Prisma.TransactionClient = prisma,
): Promise<PaidInvoice[]> {
  const rows = await client.invoice.findMany({
    where: { paidOn: { not: null } },
    select: {
      id: true,
      number: true,
      paidOn: true,
      unit: true,
      quantity: true,
      dailyRate: true,
      vatRateBp: true,
      vatBaseCents: true,
    },
  })
  return toPaidInvoices(rows.map((row) => ({ ...row, amounts: invoiceAmounts(row, null) })))
}

export const vatPurchaseSelect = {
  id: true,
  label: true,
  category: true,
  vatKind: true,
  htCents: true,
  vatCents: true,
  professionalShare: true,
  issuedOn: true,
  paidOn: true,
  fileKey: true,
  vatDeclarationId: true,
} as const satisfies Prisma.PurchaseSelect

export function toVatPurchase({
  id,
  fileKey,
  ...row
}: Prisma.PurchaseGetPayload<{ select: typeof vatPurchaseSelect }>): VatPurchase {
  return { ...row, id: purchaseIdSchema.parse(id), hasFile: fileKey !== null }
}

export async function readVatPurchases(
  client: Prisma.TransactionClient = prisma,
): Promise<VatPurchase[]> {
  const rows = await client.purchase.findMany({
    orderBy: [{ issuedOn: "asc" }, { id: "asc" }],
    select: vatPurchaseSelect,
  })
  return rows.map(toVatPurchase)
}

const EXEMPTION: VatRegimeTimeline = {
  vatLiableSince: null,
  vatRegime: null,
  vatRegimeSince: null,
  vatReturnFrequency: null,
}

export async function readVatRegime(
  client: Prisma.TransactionClient = prisma,
): Promise<VatRegimeTimeline> {
  const publisher = await client.publisher.findFirst({
    where: { legalEntity: { slug: PUBLISHER_SLUG } },
    select: {
      vatLiableSince: true,
      vatRegime: true,
      vatRegimeSince: true,
      vatReturnFrequency: true,
    },
  })
  return publisher ?? EXEMPTION
}

const toInvoiceRef = ({ id, number }: PaidInvoice): InvoiceRef => ({ id, number })

export function urssafPeriodAmounts(
  month: Date,
  invoices: readonly PaidInvoice[],
  rates: readonly DatedRate[],
): UrssafAmounts & { readonly rate: DatedRate | null; readonly invoices: InvoiceRef[] } {
  const paid = invoices.filter(({ paidOn }) => dayInPeriod(paidOn, monthBounds(month)))
  const rate = rateAt(rates, month)
  return {
    ...urssafAmounts(
      paid.map(({ htCents }) => htCents),
      rate,
    ),
    rate,
    invoices: paid.map(toInvoiceRef),
  }
}

export type PurchaseRef = Pick<VatPurchase, "id" | "label">

type PurchaseDetail = Pick<PurchaseVat, "selfAssessedBaseCents" | "equipmentCents" | "lateCents">

// `record` porte les montants saisis, tels qu'ils seront en base ; `stored` donne les acomptes de l'exercice, `purchases` sont ceux placés dans la période.
export function vatPeriodAmounts(
  period: VatPeriodKey,
  invoices: readonly PaidInvoice[],
  record: Parameters<typeof vatAmounts>[2],
  stored: readonly StoredVatPeriod[],
  purchases: readonly VatPurchase[],
): VatAmounts &
  PurchaseDetail & { readonly invoices: InvoiceRef[]; readonly purchases: PurchaseRef[] } {
  const purchaseVat = purchaseVatOf(period, purchases)
  const { selfAssessedBaseCents, equipmentCents, lateCents } = purchaseVat
  return {
    ...vatAmounts(period, invoices, record, exerciseDepositsCents(period, stored), purchaseVat),
    selfAssessedBaseCents,
    equipmentCents,
    lateCents,
    invoices: vatInvoicesOf(period, invoices).map(toInvoiceRef),
    purchases: purchases.map(({ id, label }) => ({ id, label })),
  }
}
