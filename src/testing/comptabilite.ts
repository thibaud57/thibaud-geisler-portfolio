import {
  activityReportIdSchema,
  invoiceIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
} from "@/lib/ids"
import type { AdminInvoice, AdminReportToInvoice } from "@/server/queries/comptabilite"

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
