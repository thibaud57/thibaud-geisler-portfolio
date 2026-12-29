import type { DatedRate, RateWithCeiling } from "@/lib/comptabilite/accounting-rates"
import { invoiceAmounts } from "@/lib/comptabilite/invoice-amounts"
import { invoiceDueOn } from "@/lib/comptabilite/invoices"
import { isoDayToDate } from "@/lib/date-time"
import { forecastYear, type ForecastInput, type ForecastPhase } from "@/lib/finances/forecast"
import type { LoanLine, LoanPhaseLine } from "@/lib/finances/loans"
import type { PlacementLine } from "@/lib/finances/placements"
import type { ScenarioLine } from "@/lib/finances/scenarios"
import {
  bankAccountIdSchema,
  expenseIdSchema,
  loanBalanceIdSchema,
  loanIdSchema,
  loanPhaseIdSchema,
  opportunityIdSchema,
  placementIdSchema,
  placementStatementIdSchema,
} from "@/lib/ids"
import { adminInvoice, CLIENT, month } from "@/testing/comptabilite"
import type { AdminInvoice } from "@/server/queries/comptabilite"
import type {
  AdminBankAccount,
  AdminExpense,
  AdminLoan,
  AdminPlacement,
} from "@/server/queries/finances"

export function adminExpense({
  id = "hosting",
  ...overrides
}: Partial<Omit<AdminExpense, "id">> & { id?: string } = {}): AdminExpense {
  return {
    id: expenseIdSchema.parse(id),
    version: "v1",
    name: "Hébergement web",
    company: null,
    usage: "PRO",
    category: "LOGICIEL",
    frequency: "MENSUEL",
    amountCents: 10800,
    firstChargeOn: new Date("2026-09-01"),
    endsOn: null,
    notes: null,
    purchases: [],
    ...overrides,
  }
}

export function loanPhaseLine(overrides: Partial<LoanPhaseLine> = {}): LoanPhaseLine {
  return {
    nature: "AMORTISSEMENT",
    startsOn: new Date("2025-03-10"),
    endsOn: null,
    rateBp: 0,
    paymentCents: 25000,
    insuranceCents: 400,
    ...overrides,
  }
}

export const balance = (isoDay: string, balanceCents: number) => ({
  on: isoDayToDate(isoDay),
  balanceCents,
})

// Six mois de suspension sans assurance, puis la reprise aux mêmes conditions.
export const suspendedThenResumed: readonly [LoanPhaseLine, LoanPhaseLine, LoanPhaseLine] = [
  loanPhaseLine({ endsOn: isoDayToDate("2027-03-31") }),
  loanPhaseLine({
    nature: "SUSPENSION",
    startsOn: isoDayToDate("2027-04-01"),
    endsOn: isoDayToDate("2027-09-30"),
    paymentCents: 0,
    insuranceCents: 0,
  }),
  loanPhaseLine({ startsOn: isoDayToDate("2027-10-01") }),
]

// Le prêt de départ du spec des dettes, celui que sème aussi `seedLoan`.
export function loanLine(overrides: Partial<LoanLine> = {}): LoanLine {
  return {
    direction: "EMPRUNTE",
    capitalCents: 900000,
    startedOn: new Date("2025-03-10"),
    chargeDay: 10,
    phases: [loanPhaseLine()],
    balances: [{ on: new Date("2027-03-10"), balanceCents: 300000 }],
    ...overrides,
  }
}

export const statement = (
  isoDay: string,
  valueCents: number,
  paidInCents: number | null = null,
) => ({
  on: isoDayToDate(isoDay),
  valueCents,
  paidInCents,
})

// Le placement de départ, celui que sème `seedPlacement` : relevés du plus récent au plus ancien.
export function placementLine(overrides: Partial<PlacementLine> = {}): PlacementLine {
  return {
    category: "ACTIONS",
    status: "EN_COURS",
    targetShare: 65,
    monthlyPaymentCents: 30000,
    paymentDay: 15,
    statements: [statement("2026-12-31", 1850000, 360000), statement("2025-12-31", 1420000)],
    ...overrides,
  }
}

export function adminPlacement({
  id = "etf",
  ...overrides
}: Partial<Omit<AdminPlacement, "id" | "statements"> & Pick<PlacementLine, "statements">> & {
  id?: string
} = {}): AdminPlacement {
  const placement = {
    version: "v1",
    name: "ETF Monde",
    company: { id: "globex-bourse", name: "Globex Bourse", logoFilename: null },
    vehicle: "PEA",
    notes: null,
    ...placementLine(),
    ...overrides,
  }
  return {
    ...placement,
    id: placementIdSchema.parse(id),
    statements: placement.statements.map((line, index) => ({
      ...line,
      id: placementStatementIdSchema.parse(`${id}-statement-${index}`),
      file: null,
    })),
  }
}

export function adminBankAccount({
  id = "current",
  ...overrides
}: Partial<Omit<AdminBankAccount, "id">> & { id?: string } = {}): AdminBankAccount {
  return {
    id: bankAccountIdSchema.parse(id),
    version: "v1",
    name: "Compte courant",
    company: { id: "globex-banque", name: "Globex Banque", logoFilename: null },
    kind: "PERSO",
    balanceCents: 560000,
    balanceOn: new Date("2027-03-10"),
    notes: null,
    ...overrides,
  }
}

export function adminLoan({
  id = "car",
  ...overrides
}: Partial<
  Omit<AdminLoan, "id" | "phases" | "balances"> & Pick<LoanLine, "phases" | "balances">
> & {
  id?: string
} = {}): AdminLoan {
  const loan = {
    version: "v1",
    name: "Prêt auto",
    kind: "CONSOMMATION" as const,
    company: { id: "globex-banque", name: "Globex Banque", logoFilename: null },
    counterpartyName: null,
    notes: null,
    documents: [],
    ...loanLine(),
    ...overrides,
  }
  return {
    ...loan,
    id: loanIdSchema.parse(id),
    phases: loan.phases.map((phase, index) => ({
      ...phase,
      id: loanPhaseIdSchema.parse(`${id}-phase-${index}`),
    })),
    balances: loan.balances.map((balance, index) => ({
      ...balance,
      id: loanBalanceIdSchema.parse(`${id}-balance-${index}`),
    })),
  }
}

// Les taux du spec du prévisionnel.
export function rateWithCeiling(overrides: Partial<RateWithCeiling> = {}): RateWithCeiling {
  return {
    validFrom: isoDayToDate("2026-01-01"),
    contributionRateBp: 2500,
    withAcre: false,
    taxProvisionRateBp: 200,
    microCeilingCents: 8360000,
    ...overrides,
  }
}

// Le scénario de départ, celui que sème `seedForecastScenario`.
export function scenarioLine(overrides: Partial<ScenarioLine> = {}): ScenarioLine {
  return { daysPerWeek: 3, dailyRate: 600, workingDays: 218, leaveDays: 25, ...overrides }
}

// La phase de départ : 129 jours du lundi au vendredi.
export function forecastPhase(overrides: Partial<ForecastPhase> = {}): ForecastPhase {
  return {
    missionId: opportunityIdSchema.parse("ongoing"),
    client: CLIENT,
    startDate: isoDayToDate("2027-01-01"),
    endDate: isoDayToDate("2027-06-30"),
    dailyRate: 600,
    soldDays: 100,
    ...overrides,
  }
}

// Une facture dont les montants et l'échéance suivent ses lignes ; `rate: null` la prive de taux.
export function forecastInvoice({
  rate = rateWithCeiling(),
  ...overrides
}: Parameters<typeof adminInvoice>[0] & { rate?: DatedRate | null }): AdminInvoice {
  const invoice = adminInvoice(overrides)
  return {
    ...invoice,
    dueOn: invoiceDueOn(invoice.issuedOn),
    amounts: invoiceAmounts(invoice, rate),
  }
}

// La situation de départ : janvier payé en février, février en attente.
export function forecastInput(overrides: Partial<ForecastInput> = {}): ForecastInput {
  return {
    invoices: [
      forecastInvoice({
        id: "january",
        number: "F202702-1",
        month: month("2027-01"),
        quantity: 17,
        issuedOn: isoDayToDate("2027-02-01"),
        paidOn: isoDayToDate("2027-02-20"),
      }),
      forecastInvoice({
        id: "february",
        number: "F202703-2",
        month: month("2027-02"),
        quantity: 15,
        issuedOn: isoDayToDate("2027-03-02"),
      }),
    ],
    reports: [],
    phases: [forecastPhase()],
    adjustments: [],
    rates: [rateWithCeiling()],
    ...overrides,
  }
}

export const TODAY = isoDayToDate("2027-03-15")

// L'instant du même jour que reçoivent les lectures et les écritures.
export const NOW = new Date("2027-03-15T12:00:00Z")

export const year2027 = (overrides: Partial<ForecastInput> = {}) =>
  forecastYear(forecastInput(overrides), 2027, TODAY)
