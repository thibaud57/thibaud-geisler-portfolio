import "server-only"

import type { InvoiceUnit, Prisma } from "@/generated/prisma/client"
import { rateAt, rateDateOf, type DatedRate } from "@/lib/comptabilite/accounting-rates"
import { htCents, invoiceAmounts, type InvoiceAmounts } from "@/lib/comptabilite/invoice-amounts"
import {
  invoiceDefaultsFor,
  invoiceDueOn,
  invoiceNumberRank,
  invoiceStatus,
  isInvoiceOfReport,
  isReportToInvoice,
  missingInvoiceRanks,
  type InvoiceStatus,
} from "@/lib/comptabilite/invoices"
import { zonedToday } from "@/lib/date-time"
import {
  accountingRateIdSchema,
  activityReportIdSchema,
  invoiceIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
  type AccountingRateId,
  type ActivityReportId,
  type CompanyId,
  type InvoiceId,
  type MissionPhaseId,
  type OpportunityId,
} from "@/lib/ids"
import { isVatLiable } from "@/lib/legal/vat-status"
import {
  isMissionOngoing,
  MISSION_OPPORTUNITY_WHERE,
  missionClientOf,
} from "@/lib/missions/missions"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import { companyRefSelect, type CompanyRef } from "@/server/queries/company-ref"
import {
  findPublisherCompanyId,
  findPublisherId,
  findPublisherVatLiableSince,
} from "@/server/queries/legal"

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

export interface AdminReportToInvoice {
  readonly id: ActivityReportId
  readonly opportunityId: OpportunityId
  readonly month: Date
  readonly workedDays: number
  readonly dailyRate: number
  readonly estimatedHtCents: number
  readonly phaseLabel: string
  readonly contractor: CompanyRef
  readonly client: CompanyRef | null
}

export interface BillingData {
  readonly invoices: AdminInvoice[]
  readonly missingRanks: number[]
  readonly reportsToInvoice: AdminReportToInvoice[]
  readonly ongoingOpportunityIds: ReadonlySet<OpportunityId>
  readonly today: Date
  readonly vatLiable: boolean
  readonly publisherCompanyId: CompanyId | null
  readonly formContext: InvoiceFormContext
}

export interface InvoiceFormContext {
  readonly reports: AdminReportToInvoice[]
  readonly defaultVatRateBp: number | null
}

const DEFAULT_VAT_RATE_BP = 2000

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

const uninvoicedReportSelect = {
  id: true,
  opportunityId: true,
  month: true,
  workedDays: true,
  sentAt: true,
  phase: { select: { label: true, dailyRate: true, contractor: { select: companyRefSelect } } },
  opportunity: {
    select: {
      client: { select: companyRefSelect },
      intermediary: { select: companyRefSelect },
      invoices: { select: { month: true } },
    },
  },
} as const satisfies Prisma.ActivityReportSelect

type ReportRow = Prisma.ActivityReportGetPayload<{ select: typeof uninvoicedReportSelect }>

async function readUninvoicedReports(): Promise<ReportRow[]> {
  const rows = await prisma.activityReport.findMany({
    where: { opportunity: MISSION_OPPORTUNITY_WHERE },
    select: uninvoicedReportSelect,
    orderBy: [{ month: "desc" }, { id: "desc" }],
  })
  return rows.filter(
    (row) => !row.opportunity.invoices.some((invoice) => isInvoiceOfReport(invoice, row)),
  )
}

const toReportToInvoice = (row: ReportRow): AdminReportToInvoice => {
  const line = invoiceDefaultsFor(row, row.phase)
  return {
    id: activityReportIdSchema.parse(row.id),
    opportunityId: opportunityIdSchema.parse(row.opportunityId),
    month: row.month,
    workedDays: row.workedDays,
    dailyRate: line.dailyRate,
    estimatedHtCents: htCents(line),
    phaseLabel: row.phase.label,
    contractor: row.phase.contractor,
    client: missionClientOf(row.opportunity),
  }
}

async function readOngoingOpportunityIds(today: Date): Promise<ReadonlySet<OpportunityId>> {
  const missions = await prisma.opportunity.findMany({
    where: MISSION_OPPORTUNITY_WHERE,
    select: {
      id: true,
      status: true,
      startMonth: true,
      durationMonths: true,
      phases: { select: { startDate: true, endDate: true } },
    },
  })
  return new Set(
    missions
      .filter((mission) => isMissionOngoing(mission, today))
      .map((mission) => opportunityIdSchema.parse(mission.id)),
  )
}

const toFormContext = (reports: readonly ReportRow[], vatLiable: boolean): InvoiceFormContext => ({
  // Sans jour travaillé, il n'y a rien à facturer.
  reports: reports.filter((report) => report.workedDays > 0).map(toReportToInvoice),
  defaultVatRateBp: vatLiable ? DEFAULT_VAT_RATE_BP : null,
})

async function isPublisherVatLiable(today: Date): Promise<boolean> {
  return isVatLiable(await findPublisherVatLiableSince(), today)
}

export async function findBillingDataForAdmin(now: Date): Promise<BillingData> {
  const today = zonedToday(now)
  const [
    { invoices, missingRanks },
    reports,
    ongoingOpportunityIds,
    vatLiable,
    publisherCompanyId,
  ] = await Promise.all([
    findInvoicesForAdmin(now),
    readUninvoicedReports(),
    readOngoingOpportunityIds(today),
    isPublisherVatLiable(today),
    findPublisherCompanyId(),
  ])
  return {
    invoices,
    missingRanks,
    reportsToInvoice: reports
      .filter((report) => isReportToInvoice(report, false, today))
      .map(toReportToInvoice),
    ongoingOpportunityIds,
    today,
    vatLiable,
    publisherCompanyId,
    formContext: toFormContext(reports, vatLiable),
  }
}

export async function findInvoiceFormContextForAdmin(now: Date): Promise<InvoiceFormContext> {
  const [reports, vatLiable] = await Promise.all([
    readUninvoicedReports(),
    isPublisherVatLiable(zonedToday(now)),
  ])
  return toFormContext(reports, vatLiable)
}
