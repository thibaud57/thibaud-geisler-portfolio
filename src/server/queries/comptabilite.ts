import "server-only"

import type { InvoiceUnit, Prisma } from "@/generated/prisma/client"
import { rateAt, rateDateOf, type DatedRate } from "@/lib/comptabilite/accounting-rates"
import { invoiceAmounts, type InvoiceAmounts } from "@/lib/comptabilite/invoice-amounts"
import {
  invoiceDueOn,
  invoiceNumberRank,
  invoiceStatus,
  missingInvoiceRanks,
  type InvoiceStatus,
} from "@/lib/comptabilite/invoices"
import { zonedToday } from "@/lib/date-time"
import {
  accountingRateIdSchema,
  invoiceIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
  type AccountingRateId,
  type InvoiceId,
  type MissionPhaseId,
  type OpportunityId,
} from "@/lib/ids"
import { missionClientOf } from "@/lib/missions/missions"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import { companyRefSelect, type CompanyRef } from "@/server/queries/company-ref"
import { findPublisherId } from "@/server/queries/legal"

export interface AdminInvoice {
  readonly id: InvoiceId
  readonly version: string
  readonly opportunityId: OpportunityId
  readonly phaseId: MissionPhaseId
  readonly phaseLabel: string
  readonly month: Date
  readonly number: string
  readonly rank: number | null
  readonly issuedOn: Date
  readonly dueOn: Date
  readonly paidOn: Date | null
  readonly status: InvoiceStatus
  readonly unit: InvoiceUnit
  readonly quantity: number
  readonly dailyRate: number
  readonly vatRateBp: number | null
  readonly vatBaseCents: number | null
  readonly amounts: InvoiceAmounts
  readonly appliedRate: DatedRate | null
  readonly contractor: CompanyRef
  readonly client: CompanyRef | null
  readonly notes: string | null
  readonly file: {
    readonly fileKey: string
    readonly fileName: string
    readonly size: number
  } | null
}

export interface AdminAccountingRate extends DatedRate {
  readonly id: AccountingRateId
  readonly version: string
}

const invoiceSelect = {
  id: true,
  opportunityId: true,
  phaseId: true,
  month: true,
  number: true,
  issuedOn: true,
  paidOn: true,
  unit: true,
  quantity: true,
  dailyRate: true,
  vatRateBp: true,
  vatBaseCents: true,
  notes: true,
  fileKey: true,
  fileName: true,
  size: true,
  updatedAt: true,
  phase: { select: { label: true } },
  contractor: { select: companyRefSelect },
  opportunity: {
    select: {
      client: { select: companyRefSelect },
      intermediary: { select: companyRefSelect },
    },
  },
} as const satisfies Prisma.InvoiceSelect

type InvoiceRow = Prisma.InvoiceGetPayload<{ select: typeof invoiceSelect }>

// Éditeur unique : ses taux sont les seuls, et une base sans éditeur n'en a aucun.
async function readPublisherRates() {
  const publisherId = await findPublisherId()
  if (publisherId === null) return []
  return prisma.accountingRate.findMany({
    where: { publisherId },
    orderBy: { validFrom: "asc" },
    select: {
      id: true,
      validFrom: true,
      contributionRateBp: true,
      withAcre: true,
      taxProvisionRateBp: true,
      updatedAt: true,
    },
  })
}

const toAppliedRate = (rate: DatedRate): DatedRate => ({
  validFrom: rate.validFrom,
  withAcre: rate.withAcre,
  contributionRateBp: rate.contributionRateBp,
  taxProvisionRateBp: rate.taxProvisionRateBp,
})

const toAdminInvoice = (
  row: InvoiceRow,
  rates: readonly DatedRate[],
  today: Date,
): AdminInvoice => {
  const rate = rateAt(rates, rateDateOf(row))
  return {
    id: invoiceIdSchema.parse(row.id),
    version: recordVersion([row.updatedAt]),
    opportunityId: opportunityIdSchema.parse(row.opportunityId),
    phaseId: missionPhaseIdSchema.parse(row.phaseId),
    phaseLabel: row.phase.label,
    month: row.month,
    number: row.number,
    rank: invoiceNumberRank(row.number),
    issuedOn: row.issuedOn,
    dueOn: invoiceDueOn(row.issuedOn),
    paidOn: row.paidOn,
    status: invoiceStatus(row, today),
    unit: row.unit,
    quantity: row.quantity,
    dailyRate: row.dailyRate,
    vatRateBp: row.vatRateBp,
    vatBaseCents: row.vatBaseCents,
    amounts: invoiceAmounts(row, rate),
    appliedRate: rate && toAppliedRate(rate),
    contractor: row.contractor,
    client: missionClientOf(row.opportunity),
    notes: row.notes,
    file:
      row.fileKey !== null && row.fileName !== null && row.size !== null
        ? { fileKey: row.fileKey, fileName: row.fileName, size: row.size }
        : null,
  }
}

export async function findInvoicesForAdmin(
  now: Date,
): Promise<{ invoices: AdminInvoice[]; missingRanks: number[] }> {
  const [rows, rates] = await Promise.all([
    prisma.invoice.findMany({
      select: invoiceSelect,
      orderBy: [{ issuedOn: "desc" }, { id: "desc" }],
    }),
    readPublisherRates(),
  ])
  const today = zonedToday(now)
  // Tri stable : à rang illisible (0, après les rangs ≥ 1), l'ordre par émission est gardé.
  const invoices = rows
    .map((row) => toAdminInvoice(row, rates, today))
    .toSorted((a, b) => (b.rank ?? 0) - (a.rank ?? 0))
  return {
    invoices,
    missingRanks: missingInvoiceRanks(invoices.flatMap((invoice) => invoice.rank ?? [])),
  }
}

export async function findAccountingRatesForAdmin(): Promise<AdminAccountingRate[]> {
  const rates = await readPublisherRates()
  return rates.map(({ updatedAt, id, ...rate }) => ({
    ...rate,
    id: accountingRateIdSchema.parse(id),
    version: recordVersion([updatedAt]),
  }))
}
