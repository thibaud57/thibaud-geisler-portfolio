import { isoDayToDate } from "@/lib/date-time"
import type { LoanLine, LoanPhaseLine } from "@/lib/finances/loans"
import { expenseIdSchema, loanBalanceIdSchema, loanIdSchema, loanPhaseIdSchema } from "@/lib/ids"
import type { AdminExpense, AdminLoan } from "@/server/queries/finances"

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
