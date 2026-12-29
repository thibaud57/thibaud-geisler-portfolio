import {
  activityReportIdSchema,
  invoiceIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
  purchaseIdSchema,
} from "@/lib/ids"
import type { PurchaseVat, VatPurchase } from "@/lib/comptabilite/purchase-periods"
import type { PurchaseLine } from "@/lib/comptabilite/purchases"
import type {
  AdminInvoice,
  AdminPurchase,
  AdminReportToInvoice,
  AdminUrssafPeriod,
  AdminVatPeriod,
} from "@/server/queries/comptabilite"

export const JANUARY_RETURN = {
  kind: "CA3_MENSUELLE",
  periodStart: new Date("2027-01-01"),
  periodEnd: new Date("2027-01-31"),
} as const

const CONTRACTOR = { id: "globex", name: "Globex", logoFilename: null }
export const CLIENT = { id: "acme", name: "Acme", logoFilename: null }

export function month(value: string): Date {
  return new Date(`${value}-01T00:00:00.000Z`)
}

export const NO_PURCHASE_VAT: PurchaseVat = {
  selfAssessedBaseCents: 0,
  selfAssessedCents: 0,
  recoverableCents: 0,
  equipmentCents: 0,
  lateCents: 0,
}

// Les trois colonnes d'un fichier sont nulles ensemble.
export const NO_PURCHASE_FILE = { fileKey: null, fileName: null, size: null } as const

export function purchaseLine(overrides: Partial<PurchaseLine> = {}): PurchaseLine {
  return {
    category: "MATERIEL",
    vatKind: "FACTUREE",
    htCents: 100_000,
    vatCents: 20_000,
    professionalShare: 100,
    issuedOn: new Date("2027-01-12"),
    paidOn: new Date("2027-01-15"),
    hasFile: true,
    ...overrides,
  }
}

export function vatPurchase({
  id = "screen",
  label = "Écran",
  vatDeclarationId = null,
  ...line
}: Partial<Omit<VatPurchase, "id">> & { id?: string } = {}): VatPurchase {
  return { ...purchaseLine(line), id: purchaseIdSchema.parse(id), label, vatDeclarationId }
}

export function adminPurchase({
  id,
  ...overrides
}: Partial<Omit<AdminPurchase, "id">> & { id: string }): AdminPurchase {
  return {
    id: purchaseIdSchema.parse(id),
    version: "v1",
    label: "Écran",
    supplier: "Acme Store",
    invoiceNumber: null,
    category: "MATERIEL",
    vatKind: "FACTUREE",
    htCents: 100_000,
    vatCents: 20_000,
    ttcCents: 120_000,
    professionalShare: 100,
    recoverableCents: 20_000,
    awaitedCents: 0,
    status: "A_RECUPERER",
    attached: false,
    issuedOn: new Date("2027-01-12"),
    paidOn: new Date("2027-01-15"),
    notes: null,
    file: null,
    vatPeriod: null,
    expense: null,
    ...overrides,
  }
}

export function adminInvoice({
  id,
  mission = "ongoing",
  ...overrides
}: Partial<Omit<AdminInvoice, "id">> & { id: string; mission?: string }): AdminInvoice {
  return {
    id: invoiceIdSchema.parse(id),
    version: "v1",
    opportunityId: opportunityIdSchema.parse(mission),
    phaseId: missionPhaseIdSchema.parse("phase"),
    phaseLabel: "Phase 1",
    month: month("2027-01"),
    number: "F202701-1",
    rank: 1,
    issuedOn: month("2027-02"),
    dueOn: month("2027-03"),
    paidOn: null,
    status: "EN_ATTENTE",
    unit: "JOUR",
    quantity: 10,
    dailyRate: 600,
    vatRateBp: null,
    vatBaseCents: null,
    amounts: {
      htCents: 600_000,
      hourlyRateCents: null,
      vatCents: 0,
      ttcCents: null,
      deductions: { kind: "rate_missing" },
    },
    appliedRate: null,
    contractor: CONTRACTOR,
    client: CLIENT,
    notes: null,
    file: null,
    ...overrides,
  }
}

export function adminUrssafPeriod(overrides: Partial<AdminUrssafPeriod> = {}): AdminUrssafPeriod {
  return {
    month: month("2027-02"),
    status: "A_DECLARER",
    dueOn: new Date("2027-03-31"),
    revenueEuros: 8_000,
    contributions: { kind: "computed", euros: 2_000 },
    invoices: [],
    record: null,
    appliedRate: null,
    drift: null,
    ...overrides,
  }
}

export function adminVatPeriod(overrides: Partial<AdminVatPeriod> = {}): AdminVatPeriod {
  return {
    ...JANUARY_RETURN,
    derived: true,
    status: "A_DECLARER",
    dueOn: null,
    baseCents: 1_000_000,
    collectedCents: 200_000,
    selfAssessedCents: 0,
    selfAssessedBaseCents: 0,
    purchaseVatCents: 0,
    equipmentCents: 0,
    lateCents: 0,
    otherDeductibleCents: null,
    deductibleCents: null,
    depositCents: null,
    depositsImputedCents: 0,
    payableCents: 200_000,
    invoices: [],
    purchases: [],
    record: null,
    drift: null,
    ...overrides,
  }
}

export function adminReport(id: string, mission = "ongoing"): AdminReportToInvoice {
  return {
    id: activityReportIdSchema.parse(id),
    opportunityId: opportunityIdSchema.parse(mission),
    month: month("2027-03"),
    workedDays: 19,
    dailyRate: 600,
    estimatedHtCents: 1_140_000,
    phaseLabel: "Phase 1",
    contractor: CONTRACTOR,
    client: CLIENT,
  }
}
