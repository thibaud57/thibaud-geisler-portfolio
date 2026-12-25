import "server-only"

import type {
  InvoiceUnit,
  Prisma,
  PurchaseCategory,
  PurchaseVatKind,
  UrssafDeclaration,
  VatDeclaration,
} from "@/generated/prisma/client"
import { rateAt, rateDateOf, type DatedRate } from "@/lib/comptabilite/accounting-rates"
import {
  declarationStatus,
  hasDrift,
  isSameVatPeriod,
  shownVatAmounts,
  urssafDefaultDueOn,
  urssafMonths,
  vatPeriodLabel,
  vatPeriods,
  type Contributions,
  type DeclarationStatus,
  type VatPeriodKey,
} from "@/lib/comptabilite/declarations"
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
import { vatPeriodKey, type PeriodKey } from "@/lib/comptabilite/period-ids"
import { assignVatPurchases } from "@/lib/comptabilite/purchase-periods"
import {
  awaitedVatCents,
  isPurchaseCounted,
  purchaseStatus,
  purchaseTtcCents,
  purchaseVatCents,
  recoverableVatCents,
  type PurchaseStatus,
} from "@/lib/comptabilite/purchases"
import { zonedToday } from "@/lib/date-time"
import { isActiveExpense } from "@/lib/finances/expenses"
import {
  accountingRateIdSchema,
  activityReportIdSchema,
  expenseIdSchema,
  invoiceIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
  urssafDeclarationIdSchema,
  vatDeclarationIdSchema,
  type AccountingRateId,
  type ActivityReportId,
  type CompanyId,
  type ExpenseId,
  type InvoiceId,
  type MissionPhaseId,
  type OpportunityId,
  type PurchaseId,
  type UrssafDeclarationId,
  type VatDeclarationId,
} from "@/lib/ids"
import { isVatLiable } from "@/lib/legal/vat-status"
import {
  isMissionOngoing,
  MISSION_OPPORTUNITY_WHERE,
  missionClientOf,
} from "@/lib/missions/missions"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import { compareNames } from "@/lib/text"
import { readPublisherRates } from "@/server/comptabilite/accounting-rates"
import {
  readPaidInvoices,
  readVatPurchases,
  readVatRegime,
  toVatPurchase,
  urssafPeriodAmounts,
  vatPeriodAmounts,
  vatPurchaseSelect,
  type InvoiceRef,
  type PurchaseRef,
} from "@/server/comptabilite/declaration-amounts"
import { companyRefSelect, type CompanyRef } from "@/server/queries/company-ref"
import { findPublisherCompanyId } from "@/server/queries/legal"

interface StoredFile {
  readonly fileKey: string
  readonly fileName: string
  readonly size: number
}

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
  readonly file: StoredFile | null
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

const toAppliedRate = (rate: DatedRate): DatedRate => ({
  validFrom: rate.validFrom,
  withAcre: rate.withAcre,
  contributionRateBp: rate.contributionRateBp,
  taxProvisionRateBp: rate.taxProvisionRateBp,
})

const toStoredFile = ({
  fileKey,
  fileName,
  size,
}: {
  readonly [K in keyof StoredFile]: StoredFile[K] | null
}): StoredFile | null =>
  fileKey !== null && fileName !== null && size !== null ? { fileKey, fileName, size } : null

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
    file: toStoredFile(row),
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
  return isVatLiable(await readVatRegime(), today)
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

export interface DeclarationRecord<Id extends UrssafDeclarationId | VatDeclarationId> {
  readonly id: Id
  readonly version: string
  readonly declaredOn: Date | null
  readonly debitedOn: Date | null
  readonly notes: string | null
  readonly file: StoredFile | null
}

// Une période déclarée porte ses montants figés ; `drift` donne alors ce que les factures et les achats disent aujourd'hui.
export interface AdminUrssafPeriod {
  readonly month: Date
  readonly status: DeclarationStatus
  readonly dueOn: Date
  readonly revenueEuros: number
  readonly contributions: Contributions
  readonly invoices: readonly InvoiceRef[]
  readonly record: DeclarationRecord<UrssafDeclarationId> | null
  readonly appliedRate: Pick<DatedRate, "contributionRateBp" | "withAcre"> | null
  readonly drift: { readonly currentRevenueEuros: number } | null
}

export interface AdminVatPeriod extends VatPeriodKey {
  // Faux pour une période qui n'existe que par sa fiche : acompte, régime antérieur.
  readonly derived: boolean
  readonly status: DeclarationStatus
  readonly dueOn: Date | null
  readonly baseCents: number
  readonly collectedCents: number
  readonly selfAssessedCents: number
  // À 0 quand les achats ne donnent plus l'autoliquidée déclarée.
  readonly selfAssessedBaseCents: number
  readonly purchaseVatCents: number
  // Détail des achats tels qu'ils sont aujourd'hui, à 0 quand ils ne donnent plus les montants déclarés.
  readonly equipmentCents: number
  readonly lateCents: number
  readonly otherDeductibleCents: number | null
  // Achats et autre déductible ; nul sans achat ni saisie.
  readonly deductibleCents: number | null
  readonly depositCents: number | null
  readonly depositsImputedCents: number
  readonly payableCents: number
  readonly invoices: readonly InvoiceRef[]
  readonly purchases: readonly PurchaseRef[]
  readonly record: DeclarationRecord<VatDeclarationId> | null
  readonly drift: {
    readonly currentBaseCents: number
    readonly currentCollectedCents: number
    readonly currentSelfAssessedCents: number
    readonly currentPurchaseVatCents: number
  } | null
}

const toDeclarationRecord = <Id extends UrssafDeclarationId | VatDeclarationId>(
  id: Id,
  row: UrssafDeclaration | VatDeclaration,
): DeclarationRecord<Id> => ({
  id,
  version: recordVersion([row.updatedAt]),
  declaredOn: row.declaredOn,
  debitedOn: row.debitedOn,
  notes: row.notes,
  file: toStoredFile(row),
})

const declaredContributions = (euros: number | null): Contributions =>
  euros === null ? { kind: "rate_missing" } : { kind: "computed", euros }

export async function findUrssafDeclarationsForAdmin(now: Date): Promise<AdminUrssafPeriod[]> {
  const [rows, invoices, rates] = await Promise.all([
    prisma.urssafDeclaration.findMany(),
    readPaidInvoices(),
    readPublisherRates(),
  ])
  const months = urssafMonths(
    invoices.map(({ paidOn }) => paidOn),
    rows.map(({ month }) => month),
    zonedToday(now),
  )
  return months.map((month) => {
    const row = rows.find((stored) => stored.month.getTime() === month.getTime()) ?? null
    const current = urssafPeriodAmounts(month, invoices, rates)
    const frozen = { revenueEuros: row?.declaredRevenueEuros ?? null }
    return {
      month,
      status: declarationStatus(row),
      dueOn: row?.dueOn ?? urssafDefaultDueOn(month),
      revenueEuros: frozen.revenueEuros ?? current.revenueEuros,
      contributions: row?.declaredOn
        ? declaredContributions(row.declaredContributionsEuros)
        : current.contributions,
      invoices: current.invoices,
      record: row && toDeclarationRecord(urssafDeclarationIdSchema.parse(row.id), row),
      appliedRate: current.rate && {
        contributionRateBp: current.rate.contributionRateBp,
        withAcre: current.rate.withAcre,
      },
      drift: hasDrift(frozen, current) ? { currentRevenueEuros: current.revenueEuros } : null,
    }
  })
}

export interface VatDeclarationsData {
  readonly periods: readonly AdminVatPeriod[]
  readonly regimeIncomplete: boolean
  readonly vatLiable: boolean
}

export async function findVatDeclarationsForAdmin(now: Date): Promise<VatDeclarationsData> {
  const [rows, invoices, purchases, regime] = await Promise.all([
    prisma.vatDeclaration.findMany(),
    readPaidInvoices(),
    readVatPurchases(),
    readVatRegime(),
  ])
  const today = zonedToday(now)
  const { periods, derived, regimeIncomplete } = vatPeriods(regime, rows, today)
  const assigned = assignVatPurchases(purchases, periods, rows, regime.vatLiableSince)
  return {
    periods: periods.map(({ kind, periodStart, periodEnd }) => {
      const period = { kind, periodStart, periodEnd }
      const row = rows.find((stored) => isSameVatPeriod(stored, period)) ?? null
      const counted = assigned.get(vatPeriodKey(period)) ?? []
      const current = vatPeriodAmounts(period, invoices, row, rows, counted)
      const frozen = {
        baseCents: row?.declaredBaseCents ?? null,
        collectedCents: row?.declaredCollectedCents ?? null,
        selfAssessedCents: row?.declaredSelfAssessedCents ?? null,
        purchaseVatCents: row?.declaredPurchaseVatCents ?? null,
      }
      const otherDeductibleCents = row?.otherDeductibleCents ?? null
      return {
        ...period,
        derived: derived.some((known) => isSameVatPeriod(known, period)),
        status: declarationStatus(row),
        dueOn: row?.dueOn ?? null,
        ...shownVatAmounts(kind, current, frozen, otherDeductibleCents),
        otherDeductibleCents,
        depositCents: row?.depositCents ?? null,
        depositsImputedCents: current.depositsImputedCents,
        invoices: current.invoices,
        purchases: current.purchases,
        record: row && toDeclarationRecord(vatDeclarationIdSchema.parse(row.id), row),
      }
    }),
    regimeIncomplete,
    vatLiable: isVatLiable(regime, today),
  }
}

// Dépense du budget qu'un achat règle.
export interface BudgetLine {
  readonly id: ExpenseId
  readonly name: string
}

export interface AdminPurchase {
  readonly id: PurchaseId
  readonly version: string
  readonly label: string
  readonly supplier: string
  readonly invoiceNumber: string | null
  readonly expense: BudgetLine | null
  readonly category: PurchaseCategory
  readonly vatKind: PurchaseVatKind
  readonly htCents: number
  // Calculée depuis le HT quand elle est autoliquidée.
  readonly vatCents: number
  readonly ttcCents: number
  readonly professionalShare: number
  readonly recoverableCents: number
  readonly awaitedCents: number
  readonly status: PurchaseStatus
  readonly attached: boolean
  readonly issuedOn: Date
  readonly paidOn: Date | null
  readonly notes: string | null
  readonly file: StoredFile | null
  readonly vatPeriod: { readonly id: PeriodKey; readonly label: string } | null
}

const adminPurchaseSelect = {
  ...vatPurchaseSelect,
  supplier: true,
  invoiceNumber: true,
  notes: true,
  fileName: true,
  size: true,
  updatedAt: true,
  expense: { select: { id: true, name: true } },
} as const satisfies Prisma.PurchaseSelect

export interface PurchasingData {
  readonly purchases: readonly AdminPurchase[]
  // Le formulaire juge avec elle la TVA récupérable qu'il affiche ; `null` vaut franchise.
  readonly vatLiableSince: Date | null
  // Dépenses professionnelles actives, que le formulaire propose.
  readonly expenseOptions: readonly BudgetLine[]
}

export async function findPurchasesForAdmin(now: Date): Promise<readonly AdminPurchase[]> {
  const { purchases } = await readAdminPurchases(now)
  return purchases
}

// Ce qu'une écriture d'agent relit d'un achat : sa période, qui charge tout le reste, n'y sert pas.
export async function findPurchaseState(id: PurchaseId) {
  const row = await prisma.purchase.findUnique({
    where: { id },
    select: { label: true, vatDeclarationId: true, updatedAt: true },
  })
  return (
    row && {
      label: row.label,
      attached: row.vatDeclarationId !== null,
      version: recordVersion([row.updatedAt]),
    }
  )
}

async function readAdminPurchases(
  now: Date,
): Promise<Pick<PurchasingData, "purchases" | "vatLiableSince">> {
  const [rows, records, regime] = await Promise.all([
    prisma.purchase.findMany({
      select: adminPurchaseSelect,
      orderBy: [{ issuedOn: "desc" }, { id: "desc" }],
    }),
    prisma.vatDeclaration.findMany(),
    readVatRegime(),
  ])
  const { periods } = vatPeriods(regime, records, zonedToday(now))
  const { vatLiableSince } = regime
  const purchases = rows.map((row) => ({ ...toVatPurchase(row), row }))
  const assigned = assignVatPurchases(purchases, periods, records, vatLiableSince)
  const periodRefs = periods.map((period) => ({
    id: vatPeriodKey(period),
    label: vatPeriodLabel(period),
  }))
  const periodByPurchase = new Map(
    periodRefs.flatMap((period) =>
      (assigned.get(period.id) ?? []).map((purchase) => [purchase.id, period] as const),
    ),
  )

  const adminPurchases = purchases.map(({ row, ...line }): AdminPurchase => {
    const attached = line.vatDeclarationId !== null
    // Hors assujettissement, rien n'est récupérable ni attendu.
    const counts = isPurchaseCounted(line, { vatLiableSince, attached })
    return {
      id: line.id,
      version: recordVersion([row.updatedAt]),
      label: line.label,
      supplier: row.supplier,
      invoiceNumber: row.invoiceNumber,
      expense: row.expense && {
        id: expenseIdSchema.parse(row.expense.id),
        name: row.expense.name,
      },
      category: line.category,
      vatKind: line.vatKind,
      htCents: line.htCents,
      vatCents: purchaseVatCents(line),
      ttcCents: purchaseTtcCents(line),
      professionalShare: line.professionalShare,
      recoverableCents: counts ? recoverableVatCents(line) : 0,
      awaitedCents: counts ? awaitedVatCents(line) : 0,
      status: purchaseStatus(line, { vatLiableSince, attached }),
      attached,
      issuedOn: line.issuedOn,
      paidOn: line.paidOn,
      notes: row.notes,
      file: toStoredFile(row),
      vatPeriod: periodByPurchase.get(line.id) ?? null,
    }
  })
  return { purchases: adminPurchases, vatLiableSince }
}

// Lues ici et non dans `queries/finances`, qui importe déjà ce module.
async function readBudgetLineOptions(today: Date): Promise<readonly BudgetLine[]> {
  const expenses = await prisma.expense.findMany({
    where: { usage: "PRO" },
    select: { id: true, name: true, endsOn: true },
  })
  return expenses
    .filter((expense) => isActiveExpense(expense, today))
    .toSorted(compareNames)
    .map(({ id, name }) => ({ id: expenseIdSchema.parse(id), name }))
}

export async function findPurchasingDataForAdmin(now: Date): Promise<PurchasingData> {
  const [purchasing, expenseOptions] = await Promise.all([
    readAdminPurchases(now),
    readBudgetLineOptions(zonedToday(now)),
  ])
  return { ...purchasing, expenseOptions }
}
