import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { childLog } = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() }
  // Même espion à chaque niveau : mcpLoggerFor enchaîne .child({ domain, keyId }) sur le logger de la requête
  log.child.mockReturnValue(log)
  return { childLog: log }
})
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => childLog), warn: vi.fn() } }))
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { ADMIN_ROOT } from "@/lib/admin/routes"
import { placementReportKey } from "@/lib/asset-keys"
import { isoDayToDate } from "@/lib/date-time"
import { FINANCE_ENTITIES } from "@/lib/finances/record-links"
import { ASSISTANT_ENTITIES } from "@/lib/schemas/assistant"
import { balance, loanPhaseLine, statement, suspendedThenResumed } from "@/testing/finances"
import { deleteArgs, jsonOf, setupMcpSession, textOf } from "@/testing/mcp"
import {
  holdWrite,
  prisma,
  resetDatabase,
  seedAccountingRate,
  seedBankAccount,
  seedCompanyId,
  seedExpense,
  seedForecastScenario,
  seedInstitution,
  seedLoan,
  seedLoanDocument,
  seedPlacement,
  seedPurchase,
} from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"

import { FINANCES_ENTITY_BY_NAME, FINANCES_ENTITY_NAMES } from "./registry"

const { client, call } = setupMcpSession("finances")

beforeEach(async () => {
  // Prochain prélèvement, jour futur d'un solde et année d'un scénario dépendent du jour.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-15T10:00:00Z") })
  // LegalEntity : sa cascade vide les taux, que lit un scénario.
  await resetDatabase([...FINANCE_TEST_TABLES, "Purchase", "LegalEntity"])
})

afterEach(() => {
  vi.useRealTimers()
})

const create = (entity: string, data: Record<string, unknown>) =>
  call("finances_create", { entity, data })

const update = (entity: string, id: string, fields: Record<string, unknown>) =>
  call("finances_update", { entity, id, fields })

const fetchRecord = (entity: string, id: string) => call("finances_fetch", { entity, id })

const remove = (entity: string, id: string, label: string) =>
  call("finances_delete", deleteArgs(entity, id, label))

describe("expense", () => {
  const storedExpense = (id: string) => prisma.expense.findUniqueOrThrow({ where: { id } })

  const createExpenseCall = (data: Record<string, unknown> = {}) =>
    create("expense", {
      name: "Assurance habitation",
      usage: "PERSO",
      category: "ASSURANCE",
      frequency: "TRIMESTRIEL",
      amount: 240,
      ...data,
    })

  it("finds an expense by its name or its company", async () => {
    const companyId = await seedCompanyId()
    const id = await seedExpense({ name: "Assurance habitation", companyId })
    await seedExpense()
    const search = (query: string) => call("finances_search", { query })

    const byName = await search("habitation")
    const byCompany = await search("acm")

    for (const result of [byName, byCompany]) {
      expect(jsonOf(result)).toEqual({
        results: [expect.objectContaining({ entity: "expense", id })],
      })
    }
  })

  it("tells two expenses of the same name apart by their company", async () => {
    await seedExpense({ name: "Assurance", companyId: await seedCompanyId() })
    await seedExpense({ name: "Assurance" })

    const result = await call("finances_search", { query: "assurance" })

    const { results } = jsonOf(result) as { results: { label: string; hint: string }[] }
    expect(results.map(({ label }) => label)).toEqual(["Assurance", "Assurance"])
    expect(results.filter(({ hint }) => hint.includes("Acme"))).toHaveLength(1)
  })

  it("returns the monthly and yearly cost", async () => {
    const companyId = await seedCompanyId()
    const id = await seedExpense({ companyId, amountCents: 24000, frequency: "TRIMESTRIEL" })

    const result = await fetchRecord("expense", id)

    expect(jsonOf(result)).toMatchObject({
      company: { id: companyId, name: "Acme" },
      amount: 240,
      monthlyCost: 80,
      yearlyCost: 960,
      firstChargeOn: "2026-09-01",
      nextChargeOn: "2027-06-01",
    })
  })

  it("filters by usage", async () => {
    await seedExpense()
    const id = await seedExpense({ name: "Assurance habitation", usage: "PERSO" })

    const result = await call("finances_query", { entity: "expense", filters: { usage: "PERSO" } })

    expect(jsonOf(result)).toMatchObject({ total: 1, rows: [{ id }] })
  })

  it.each([
    { filters: { category: "ASSURANCE" }, expected: "Assurance habitation" },
    { filters: { active: true }, expected: "Assurance habitation" },
    { filters: { active: false }, expected: "Ancien abonnement" },
  ])("filters by $filters", async ({ filters, expected }) => {
    await seedExpense({ name: "Assurance habitation", category: "ASSURANCE" })
    await seedExpense({ name: "Ancien abonnement", endsOn: isoDayToDate("2027-01-31") })

    const result = await call("finances_query", { entity: "expense", filters })

    expect(jsonOf(result)).toMatchObject({ total: 1, rows: [{ name: expected }] })
  })

  it("creates an expense in euros", async () => {
    const result = await createExpenseCall()

    const stored = await prisma.expense.findFirstOrThrow()
    expect(jsonOf(result)).toEqual({ id: stored.id })
    expect(stored).toMatchObject({
      amountCents: 24000,
      companyId: null,
      firstChargeOn: null,
      endsOn: null,
      notes: null,
    })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("changes one field and keeps the others", async () => {
    const companyId = await seedCompanyId()
    const id = await seedExpense({ companyId, notes: "Contrat annuel" })
    const before = await storedExpense(id)

    const result = await update("expense", id, { amount: 12.99 })

    expect(jsonOf(result)).toEqual({ id })
    expect(await storedExpense(id)).toEqual({ ...before, amountCents: 1299 })
  })

  it("turns a stale version into a readable error", async () => {
    // Version antérieure : l'horloge figée du test rendrait sinon la même après l'écriture concurrente.
    const id = await seedExpense({ updatedAt: new Date("2027-03-01T10:00:00Z") })
    const concurrent = await holdWrite((tx) =>
      tx.expense.update({ where: { id }, data: { amountCents: 500 } }),
    )

    const result = await concurrent.resolveAfterCommit(update("expense", id, { amount: 20 }))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("fetch it again")
    expect(await storedExpense(id)).toMatchObject({ amountCents: 500 })
  })

  it("refuses a zero amount", async () => {
    const result = await createExpenseCall({ amount: 0 })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("positive number of euros")
    expect(await prisma.expense.count()).toBe(0)
  })

  it("refuses an end before the first charge at creation", async () => {
    const result = await createExpenseCall({
      firstChargeOn: "2027-02-01",
      endsOn: "2027-01-31",
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("endsOn cannot be before firstChargeOn")
    expect(await prisma.expense.count()).toBe(0)
  })

  it("refuses an end before the first charge given alone", async () => {
    const id = await seedExpense()

    const result = await update("expense", id, { endsOn: "2026-08-31" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("endsOn cannot be before firstChargeOn")
    expect(await storedExpense(id)).toMatchObject({ endsOn: null })
  })

  it("returns a domain refusal as a tool error", async () => {
    const id = await seedExpense()
    await seedPurchase({ expenseId: id })

    const result = await update("expense", id, { usage: "PERSO" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("usage_has_purchases")
    expect(await storedExpense(id)).toMatchObject({ usage: "PRO" })
  })

  it("deletes with the exact name", async () => {
    const id = await seedExpense()

    const result = await remove("expense", id, "Hébergement web")

    expect(jsonOf(result)).toEqual({
      deleted: { entity: "expense", id, label: "Hébergement web" },
      cascade: [],
    })
    expect(await prisma.expense.count()).toBe(0)
  })

  it("refuses another label", async () => {
    const id = await seedExpense()

    const result = await remove("expense", id, "Hebergement web")

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('is named "Hébergement web"')
    expect(await prisma.expense.count()).toBe(1)
  })
})

describe("bank-account", () => {
  const storedAccount = (id: string) => prisma.bankAccount.findUniqueOrThrow({ where: { id } })

  it("creates an account", async () => {
    const companyId = await seedCompanyId()

    const result = await create("bank-account", {
      name: "Compte joint",
      companyId,
      kind: "PERSO",
      balance: 1250.5,
      balanceOn: "2027-03-15",
    })

    const stored = await prisma.bankAccount.findFirstOrThrow()
    expect(jsonOf(result)).toEqual({ id: stored.id })
    expect(stored).toMatchObject({
      companyId,
      balanceCents: 125050,
      balanceOn: isoDayToDate("2027-03-15"),
      notes: null,
    })
  })

  it("filters by kind", async () => {
    await seedBankAccount()
    const id = await seedBankAccount({ name: "Compte pro", kind: "PRO" })

    const result = await call("finances_query", {
      entity: "bank-account",
      filters: { kind: "PRO" },
    })

    expect(jsonOf(result)).toMatchObject({ total: 1, rows: [{ id }] })
  })

  it("replaces the balance and its date", async () => {
    const id = await seedBankAccount()
    const before = await storedAccount(id)

    const result = await update("bank-account", id, { balance: 4200, balanceOn: "2027-03-14" })

    expect(jsonOf(result)).toEqual({ id })
    expect(await storedAccount(id)).toEqual({
      ...before,
      balanceCents: 420000,
      balanceOn: isoDayToDate("2027-03-14"),
    })
  })

  it("refuses a balance dated in the future", async () => {
    const id = await seedBankAccount()

    const result = await update("bank-account", id, { balanceOn: "2027-03-16" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("cannot be in the future")
    expect(await storedAccount(id)).toMatchObject({ balanceOn: isoDayToDate("2027-03-10") })
  })

  it("refuses a new balance without its day", async () => {
    const id = await seedBankAccount()

    const result = await update("bank-account", id, { balance: 4200 })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("Send balanceOn with balance")
    expect(await storedAccount(id)).toMatchObject({ balanceCents: 560000 })
  })

  it("accepts an overdraft", async () => {
    const id = await seedBankAccount()

    await update("bank-account", id, { balance: -120.55, balanceOn: "2027-03-10" })

    expect(await storedAccount(id)).toMatchObject({ balanceCents: -12055 })
    expect(jsonOf(await fetchRecord("bank-account", id))).toMatchObject({
      name: "Compte courant",
      company: { name: "Globex Banque" },
      balance: -120.55,
      balanceOn: "2027-03-10",
    })
  })

  it("deletes an account", async () => {
    const id = await seedBankAccount()

    const result = await remove("bank-account", id, "Compte courant")

    expect(jsonOf(result)).toMatchObject({ deleted: { entity: "bank-account", id } })
    expect(await prisma.bankAccount.count()).toBe(0)
  })
})

describe("forecast-scenario", () => {
  const storedScenario = (id: string) =>
    prisma.forecastScenario.findUniqueOrThrow({ where: { id } })

  const createScenarioCall = (data: Record<string, unknown> = {}) =>
    create("forecast-scenario", {
      name: "Quatre jours par semaine",
      daysPerWeek: 4,
      dailyRate: 650,
      ...data,
    })

  it("returns the computed amounts of next year", async () => {
    await seedAccountingRate({ contributionRateBp: 2500, taxProvisionRateBp: 200 })
    const id = await seedForecastScenario()

    const result = await fetchRecord("forecast-scenario", id)

    expect(jsonOf(result)).toMatchObject({
      name: "Trois jours par semaine",
      year: 2028,
      days: 116,
      revenue: 69600,
      contributions: 17400,
      tax: 1392,
      net: 50808,
    })
  })

  it("creates a scenario with the default days", async () => {
    const result = await createScenarioCall()

    const stored = await prisma.forecastScenario.findFirstOrThrow()
    expect(jsonOf(result)).toEqual({ id: stored.id })
    expect(stored).toMatchObject({
      daysPerWeek: 4,
      dailyRate: 650,
      workingDays: 218,
      leaveDays: 25,
      notes: null,
    })
  })

  it("changes one field and keeps the others", async () => {
    const id = await seedForecastScenario()
    const before = await storedScenario(id)

    const result = await update("forecast-scenario", id, { daysPerWeek: 3.5 })

    expect(jsonOf(result)).toEqual({ id })
    expect(await storedScenario(id)).toEqual({ ...before, daysPerWeek: 3.5 })
  })

  it("refuses more leave than working days", async () => {
    const id = await seedForecastScenario()

    const created = await createScenarioCall({ workingDays: 20, leaveDays: 21 })
    const updated = await update("forecast-scenario", id, { workingDays: 24 })

    for (const result of [created, updated]) {
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("leaveDays cannot exceed workingDays")
    }
    expect(await prisma.forecastScenario.findMany()).toMatchObject([{ workingDays: 218 }])
  })

  it("deletes a scenario", async () => {
    const id = await seedForecastScenario()

    const result = await remove("forecast-scenario", id, "Trois jours par semaine")

    expect(jsonOf(result)).toMatchObject({ deleted: { entity: "forecast-scenario", id } })
    expect(await prisma.forecastScenario.count()).toBe(0)
  })
})

const storedLoan = (id: string) =>
  prisma.loan.findUniqueOrThrow({
    where: { id },
    include: { phases: { orderBy: { startsOn: "asc" } }, balances: { orderBy: { on: "asc" } } },
  })

// Le prêt immobilier du spec, créé par l'outil.
const createMortgage = async (data: Record<string, unknown> = {}) =>
  create("loan", {
    name: "Prêt travaux",
    kind: "IMMOBILIER",
    direction: "EMPRUNTE",
    companyId: await seedInstitution("globex-banque", "Globex Banque"),
    capital: 200000,
    startedOn: "2024-06-05",
    chargeDay: 5,
    rate: 3.45,
    payment: 980,
    balance: 187500,
    balanceOn: "2026-12-05",
    ...data,
  })

const createdMortgageId = async () => {
  await createMortgage()
  const { id } = await prisma.loan.findFirstOrThrow()
  return id
}

const suspension = (loanId: string) => ({
  loanId,
  nature: "SUSPENSION",
  startsOn: "2027-04-05",
  endsOn: "2027-10-04",
})

describe("loan", () => {
  it("finds a loan by its name or its lender", async () => {
    const id = await seedLoan()
    await seedLoan({ loan: { name: "Avance", counterpartyName: "Jane Doe" } })
    const search = (query: string) => call("finances_search", { query })

    const byName = await search("auto")
    const byLender = await search("globex")

    for (const result of [byName, byLender]) {
      expect(jsonOf(result)).toEqual({
        results: [expect.objectContaining({ entity: "loan", id })],
      })
    }
  })

  it.each([{ kind: "ENTRE_PROCHES" }, { direction: "PRETE" }])(
    "filters loans by %o",
    async (filters) => {
      await seedLoan()
      await seedLoan({
        loan: {
          name: "Avance",
          kind: "ENTRE_PROCHES",
          direction: "PRETE",
          counterpartyName: "Jane Doe",
        },
      })

      const result = await call("finances_query", { entity: "loan", filters })

      expect(jsonOf(result)).toMatchObject({ total: 1, rows: [{ name: "Avance" }] })
    },
  )

  it("creates a loan with its first balance and its phase", async () => {
    const result = await createMortgage()

    const { id } = await prisma.loan.findFirstOrThrow()
    expect(jsonOf(result)).toEqual({ id })
    expect(await storedLoan(id)).toMatchObject({
      capitalCents: 20000000,
      counterpartyName: null,
      notes: null,
      phases: [
        {
          nature: "AMORTISSEMENT",
          startsOn: isoDayToDate("2024-06-05"),
          endsOn: null,
          rateBp: 345,
          paymentCents: 98000,
          insuranceCents: 0,
        },
      ],
      balances: [{ on: isoDayToDate("2026-12-05"), balanceCents: 18750000 }],
    })
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_ROOT, "layout")
  })

  it("refuses a rate given in basis points", async () => {
    const result = await createMortgage({ rate: 345 })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("not basis points")
    expect(await prisma.loan.count()).toBe(0)
  })

  it("creates a loan between relatives without a company", async () => {
    const result = await createMortgage({
      kind: "ENTRE_PROCHES",
      companyId: undefined,
      counterpartyName: "Jane Doe",
    })

    expect(result.isError).toBeUndefined()
    expect(await prisma.loan.findFirstOrThrow()).toMatchObject({
      companyId: null,
      counterpartyName: "Jane Doe",
    })
  })

  it.each(["ENTRE_PROCHES", "IMMOBILIER"])(
    "refuses a company and a relative together (%s)",
    async (kind) => {
      const result = await createMortgage({ kind, counterpartyName: "Jane Doe" })

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("counterpartyName")
      expect(await prisma.loan.count()).toBe(0)
    },
  )

  it.each(["ENTRE_PROCHES", "CONSOMMATION"])(
    "refuses a loan without the counterparty of its kind (%s)",
    async (kind) => {
      const result = await createMortgage({ kind, companyId: null })

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("companyId")
      expect(await prisma.loan.count()).toBe(0)
    },
  )

  it.each([
    { today: "amortises", phases: [loanPhaseLine({ rateBp: 345 })] },
    {
      today: "is suspended",
      phases: [
        loanPhaseLine({ rateBp: 345, endsOn: isoDayToDate("2027-02-28") }),
        loanPhaseLine({
          nature: "SUSPENSION",
          startsOn: isoDayToDate("2027-03-01"),
          endsOn: isoDayToDate("2027-09-30"),
          paymentCents: 0,
        }),
        loanPhaseLine({ rateBp: 345, startsOn: isoDayToDate("2027-10-01") }),
      ],
    },
    {
      today: "is past every phase",
      phases: [loanPhaseLine({ rateBp: 345, endsOn: isoDayToDate("2027-02-28") })],
    },
    {
      today: "is before the first phase",
      phases: [loanPhaseLine({ rateBp: 345, startsOn: isoDayToDate("2027-04-01") })],
    },
    { today: "is repaid", phases: [loanPhaseLine({ rateBp: 345 })], owed: 0 },
  ])(
    "renames a loan without touching its phase or its balance (it $today)",
    async ({ phases, owed = 300000 }) => {
      const id = await seedLoan({
        phases,
        balances: [balance("2026-03-10", 500000), balance("2027-03-10", owed)],
      })
      const before = await storedLoan(id)

      const result = await update("loan", id, { name: "Prêt travaux" })

      expect(jsonOf(result)).toEqual({ id })
      expect(await storedLoan(id)).toEqual({
        ...before,
        name: "Prêt travaux",
        updatedAt: expect.any(Date) as unknown,
      })
    },
  )

  it("changes the capital in euros", async () => {
    const id = await seedLoan()

    await update("loan", id, { capital: 9500.5 })

    expect(await storedLoan(id)).toMatchObject({ capitalCents: 950050 })
  })

  it("drops the company when the loan becomes one between relatives", async () => {
    const id = await seedLoan()

    const result = await update("loan", id, {
      kind: "ENTRE_PROCHES",
      counterpartyName: "Jane Doe",
    })

    expect(jsonOf(result)).toEqual({ id })
    expect(await storedLoan(id)).toMatchObject({
      companyId: null,
      counterpartyName: "Jane Doe",
    })
  })

  it("refuses a relative on a loan taken from a company", async () => {
    const id = await seedLoan()

    const result = await update("loan", id, { counterpartyName: "Jane Doe" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("counterpartyName")
    expect(await storedLoan(id)).toMatchObject({ counterpartyName: null })
  })

  it("refuses a start after a recorded balance", async () => {
    const id = await seedLoan()

    const result = await update("loan", id, { startedOn: "2027-03-11" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("send an earlier startedOn")
    expect(await storedLoan(id)).toMatchObject({ startedOn: isoDayToDate("2025-03-10") })
  })

  it("returns the current payment and the projected end", async () => {
    const id = await seedLoan()

    const result = await fetchRecord("loan", id)

    expect(jsonOf(result)).toMatchObject({
      name: "Prêt auto",
      company: { name: "Globex Banque" },
      counterpartyName: null,
      capital: 9000,
      startedOn: "2025-03-10",
      currentPayment: 254,
      projectedEndOn: "2028-03-10",
      phases: [
        {
          label: "Prêt auto · Amortissement du 2025-03-10",
          loanId: id,
          payment: 250,
          insurance: 4,
          rate: 0,
        },
      ],
      balances: [{ label: "Prêt auto · 2027-03-10", loanId: id, balance: 3000 }],
      documents: [],
    })
  })

  it("refuses an agent a loan that carries a document", async () => {
    const id = await seedLoan()
    await seedLoanDocument(id)

    const result = await remove("loan", id, "Prêt auto")

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("Dettes screen")
    expect(await prisma.loan.count()).toBe(1)
    expect(await prisma.loanDocument.count()).toBe(1)
  })

  it("deletes a loan and names its phases and balances", async () => {
    const id = await seedLoan()
    const { phases, balances } = await storedLoan(id)

    const result = await remove("loan", id, "Prêt auto")

    expect(jsonOf(result)).toEqual({
      deleted: { entity: "loan", id, label: "Prêt auto" },
      cascade: [
        { entity: "loan-phase", ids: phases.map((phase) => phase.id) },
        { entity: "loan-balance", ids: balances.map((line) => line.id) },
      ],
    })
    expect(await prisma.loan.count()).toBe(0)
  })

  it("keeps a loan that receives a document meanwhile", async () => {
    const loanId = await seedLoan({ loan: { updatedAt: new Date("2027-03-01T10:00:00Z") } })
    const concurrent = await holdWrite(async (tx) => {
      await tx.loan.update({ where: { id: loanId }, data: { updatedAt: new Date() } })
      await tx.loanDocument.create({
        data: {
          loanId,
          fileKey: "freelance/finances/dettes/x.pdf",
          fileName: "offre.pdf",
          size: 9,
        },
      })
    })

    const result = await concurrent.resolveAfterCommit(remove("loan", loanId, "Prêt auto"))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("fetch it again")
    expect(await prisma.loanDocument.count({ where: { loanId } })).toBe(1)
  })
})

describe("loan-phase", () => {
  const storedPhases = async (loanId: string) => (await storedLoan(loanId)).phases

  const seededPhaseId = async (loanId: string) =>
    (await prisma.loanPhase.findFirstOrThrow({ where: { loanId }, orderBy: { startsOn: "asc" } }))
      .id

  const projectedEndOf = async (loanId: string) =>
    z.object({ projectedEndOn: z.string() }).parse(jsonOf(await fetchRecord("loan", loanId)))
      .projectedEndOn

  it("splits the amortisation around a suspension", async () => {
    const loanId = await createdMortgageId()

    await create("loan-phase", suspension(loanId))

    const amortisation = { nature: "AMORTISSEMENT", rate: 3.45, payment: 980 }
    expect(jsonOf(await fetchRecord("loan", loanId))).toMatchObject({
      phases: [
        { ...amortisation, startsOn: "2024-06-05", endsOn: "2027-04-04" },
        { nature: "SUSPENSION", startsOn: "2027-04-05", endsOn: "2027-10-04", payment: 0, rate: 0 },
        { ...amortisation, startsOn: "2027-10-05", endsOn: null },
      ],
    })
  })

  it("pushes the projected end back", async () => {
    const loanId = await createdMortgageId()
    const before = await projectedEndOf(loanId)

    await create("loan-phase", suspension(loanId))

    expect((await projectedEndOf(loanId)) > before).toBe(true)
  })

  it("refuses an overlap", async () => {
    const loanId = await seedLoan({ phases: [...suspendedThenResumed] })

    const result = await create("loan-phase", {
      ...suspension(loanId),
      startsOn: "2027-09-01",
      endsOn: "2027-10-31",
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("phase_overlap")
    expect(await storedPhases(loanId)).toHaveLength(3)
  })

  it.each([{ payment: 980 }, { rate: 3.45 }])(
    "refuses a suspension that carries %o",
    async (terms) => {
      const loanId = await seedLoan()

      const result = await create("loan-phase", { ...suspension(loanId), ...terms })

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("A suspension carries no payment and no rate")
      expect(await storedPhases(loanId)).toHaveLength(1)
    },
  )

  it("requires the payment and the rate outside a suspension", async () => {
    const loanId = await seedLoan()

    const result = await create("loan-phase", { ...suspension(loanId), nature: "DIFFERE" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("rate and payment are required")
    expect(await storedPhases(loanId)).toHaveLength(1)
  })

  it("changes one field and keeps the others", async () => {
    const loanId = await seedLoan()
    const [before] = await storedPhases(loanId)
    const id = await seededPhaseId(loanId)

    const result = await update("loan-phase", id, { insurance: 12.5 })

    expect(jsonOf(result)).toEqual({ id })
    expect(await storedPhases(loanId)).toEqual([{ ...before, insuranceCents: 1250 }])
  })

  it("clears the payment and the rate of a phase turned into a suspension", async () => {
    const loanId = await seedLoan({ phases: [loanPhaseLine({ rateBp: 345 })] })

    await update("loan-phase", await seededPhaseId(loanId), { nature: "SUSPENSION" })

    expect(await storedPhases(loanId)).toMatchObject([
      { nature: "SUSPENSION", rateBp: 0, paymentCents: 0, insuranceCents: 400 },
    ])
  })

  it("requires the payment and the rate to end a suspension", async () => {
    const loanId = await seedLoan({
      phases: [loanPhaseLine({ nature: "SUSPENSION", paymentCents: 0 })],
    })

    const result = await update("loan-phase", await seededPhaseId(loanId), {
      nature: "AMORTISSEMENT",
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("rate and payment are required")
    expect(await storedPhases(loanId)).toMatchObject([{ nature: "SUSPENSION" }])
  })

  it("refuses an end before the start", async () => {
    const loanId = await seedLoan()

    const result = await update("loan-phase", await seededPhaseId(loanId), {
      endsOn: "2025-03-09",
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("endsOn cannot be before startsOn")
    expect(await storedPhases(loanId)).toMatchObject([{ endsOn: null }])
  })

  it("lists the phases of a loan", async () => {
    const loanId = await seedLoan({ phases: [...suspendedThenResumed] })

    const result = await call("finances_query", {
      entity: "loan-phase",
      filters: { loanId },
    })

    expect(jsonOf(result)).toMatchObject({
      total: 3,
      rows: [
        { label: "Prêt auto · Amortissement du 2025-03-10" },
        { label: "Prêt auto · Suspension du 2027-04-01" },
        { label: "Prêt auto · Amortissement du 2027-10-01" },
      ],
    })
  })

  it("deletes a phase by its label", async () => {
    const loanId = await createdMortgageId()
    await create("loan-phase", suspension(loanId))
    const { id } = await prisma.loanPhase.findFirstOrThrow({ where: { nature: "SUSPENSION" } })

    const result = await remove("loan-phase", id, "Prêt travaux · Suspension du 2027-04-05")

    expect(jsonOf(result)).toMatchObject({ deleted: { entity: "loan-phase", id } })
    expect(await storedPhases(loanId)).toHaveLength(2)
  })
})

describe("loan-balance", () => {
  const storedBalances = async (loanId: string) => (await storedLoan(loanId)).balances

  const oldestBalance = (loanId: string) =>
    prisma.loanBalance.findFirstOrThrow({ where: { loanId }, orderBy: { on: "asc" } })

  const addBalance = (loanId: string, on: string, amount: number) =>
    create("loan-balance", { loanId, on, balance: amount })

  it("adds a balance then corrects it on the same date", async () => {
    const loanId = await seedLoan()

    const added = await addBalance(loanId, "2027-03-12", 2900)
    const corrected = await addBalance(loanId, "2027-03-12", 2850.5)

    expect(jsonOf(corrected)).toEqual(jsonOf(added))
    expect(await storedBalances(loanId)).toMatchObject([
      { balanceCents: 300000 },
      { on: isoDayToDate("2027-03-12"), balanceCents: 285050 },
    ])
  })

  it("changes one field and keeps the others", async () => {
    const loanId = await seedLoan()
    const before = await oldestBalance(loanId)

    await update("loan-balance", before.id, { balance: 0 })

    expect(await storedBalances(loanId)).toEqual([{ ...before, balanceCents: 0 }])
  })

  it("turns a write on the loan meanwhile into a readable error", async () => {
    // Version antérieure : l'horloge figée du test rendrait sinon la même après l'écriture concurrente.
    const loanId = await seedLoan({ loan: { updatedAt: new Date("2027-03-01T10:00:00Z") } })
    const before = await oldestBalance(loanId)
    const concurrent = await holdWrite((tx) =>
      tx.loan.update({ where: { id: loanId }, data: { name: "Prêt travaux" } }),
    )

    const result = await concurrent.resolveAfterCommit(
      update("loan-balance", before.id, { balance: 0 }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("fetch it again")
    expect(await storedBalances(loanId)).toEqual([before])
  })

  it("refuses a balance in the future", async () => {
    const loanId = await seedLoan()

    const result = await addBalance(loanId, "2027-03-16", 2900)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("cannot be in the future")
    expect(await storedBalances(loanId)).toHaveLength(1)
  })

  it("refuses a balance before the start of the loan", async () => {
    const loanId = await seedLoan()

    const result = await addBalance(loanId, "2025-03-09", 2900)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("balance_out_of_range")
    expect(await storedBalances(loanId)).toHaveLength(1)
  })

  it("lists the balances of a loan from the oldest", async () => {
    const loanId = await seedLoan({
      balances: [balance("2027-03-10", 300000), balance("2026-03-10", 500000)],
    })

    const result = await call("finances_query", { entity: "loan-balance", filters: { loanId } })

    expect(jsonOf(result)).toMatchObject({
      total: 2,
      rows: [{ on: "2026-03-10" }, { on: "2027-03-10" }],
    })
  })

  it("keeps the last balance", async () => {
    const loanId = await seedLoan()
    const only = await oldestBalance(loanId)

    const result = await remove("loan-balance", only.id, "Prêt auto · 2027-03-10")

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("last_balance")
    expect(await storedBalances(loanId)).toHaveLength(1)
  })

  it("deletes a balance by its label", async () => {
    const loanId = await seedLoan({
      balances: [balance("2026-03-10", 500000), balance("2027-03-10", 300000)],
    })
    const oldest = await oldestBalance(loanId)

    await remove("loan-balance", oldest.id, "Prêt auto · 2026-03-10")

    expect(await storedBalances(loanId)).toMatchObject([{ balanceCents: 300000 }])
  })
})

describe("loan-document", () => {
  it("returns a document by its name and its size, without its key", async () => {
    const loanId = await seedLoan()
    const id = await seedLoanDocument(loanId)

    const fetched = await fetchRecord("loan-document", id)
    const listed = await call("finances_query", { entity: "loan-document", filters: { loanId } })

    const view = { id, label: "Prêt auto · offre.pdf", loanId, name: "offre.pdf", size: 1024 }
    expect(jsonOf(fetched)).toEqual(view)
    expect(jsonOf(listed)).toEqual({ total: 1, rows: [view] })
  })

  it("sends creation and update to the upload tool", async () => {
    const loanId = await seedLoan()
    const id = await seedLoanDocument(loanId)

    const created = await create("loan-document", { loanId, name: "tableau.pdf" })
    const updated = await update("loan-document", id, { name: "tableau.pdf" })

    for (const result of [created, updated]) {
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(
        "A loan document is added with finances_upload: entity loan, slot document, name.",
      )
    }
    expect(await prisma.loanDocument.findMany()).toMatchObject([{ fileName: "offre.pdf" }])
  })

  it("is not an entity of finances_delete", async () => {
    const { tools } = await client().listTools()

    const remover = tools.find((tool) => tool.name === "finances_delete")
    const entityEnum = z.object({ enum: z.array(z.string()) })
    const { enum: deletable } = entityEnum.parse(remover?.inputSchema.properties?.["entity"])
    expect(deletable).toContain("loan")
    expect(deletable).not.toContain("loan-document")
  })
})

const PLACEMENT_NAME = "PEA Acme"

type PlacementSeed = NonNullable<Parameters<typeof seedPlacement>[0]>

const seedPea = async ({ statements, placement }: PlacementSeed = {}) =>
  seedPlacement({
    statements,
    placement: {
      name: PLACEMENT_NAME,
      companyId: await seedInstitution("globex-banque", "Globex Banque"),
      ...placement,
    },
  })

const reportedStatement = () => ({
  ...statement("2026-12-31", 1940000, 600000),
  fileKey: placementReportKey(crypto.randomUUID(), "pdf"),
  fileName: "rapport.pdf",
  size: 1024,
})

// Comme l'écran : le rapport s'écrit avec la version du placement.
const holdReportOn = (statementId: string) => {
  const { fileKey, fileName, size } = reportedStatement()
  return holdWrite((tx) =>
    tx.placementStatement.update({
      where: { id: statementId },
      data: { fileKey, fileName, size, placement: { update: { updatedAt: new Date() } } },
    }),
  )
}

const storedStatements = (placementId: string) =>
  prisma.placementStatement.findMany({ where: { placementId }, orderBy: { on: "desc" } })

const latestStatementId = async (placementId: string) =>
  (
    await prisma.placementStatement.findFirstOrThrow({
      where: { placementId },
      orderBy: { on: "desc" },
    })
  ).id

describe("placement", () => {
  const storedPlacement = (id: string) => prisma.placement.findUniqueOrThrow({ where: { id } })

  const createPlacementCall = async (data: Record<string, unknown> = {}) =>
    create("placement", {
      name: PLACEMENT_NAME,
      companyId: await seedInstitution("globex-banque", "Globex Banque"),
      category: "ACTIONS",
      vehicle: "PEA",
      targetShare: 65,
      monthlyPayment: 500,
      paymentDay: 5,
      ...data,
    })

  it("finds a placement by its name or its institution", async () => {
    const id = await seedPea()
    await seedPlacement({ placement: { name: "Livret", companyId: await seedCompanyId() } })
    const search = (query: string) => call("finances_search", { query })

    const byName = await search("pea")
    const byInstitution = await search("banque")

    for (const result of [byName, byInstitution]) {
      expect(jsonOf(result)).toEqual({
        results: [expect.objectContaining({ entity: "placement", id })],
      })
    }
  })

  it.each([
    { filters: { category: "EPARGNE" }, expected: "Livret" },
    { filters: { status: "EN_COURS" }, expected: PLACEMENT_NAME },
  ])("filters by $filters", async ({ filters, expected }) => {
    await seedPea()
    await seedPlacement({
      placement: {
        name: "Livret",
        category: "EPARGNE",
        targetShare: null,
        status: "EN_PAUSE",
        companyId: await seedCompanyId(),
      },
    })

    const result = await call("finances_query", { entity: "placement", filters })

    expect(jsonOf(result)).toMatchObject({ total: 1, rows: [{ name: expected }] })
  })

  it("creates a placement", async () => {
    const result = await createPlacementCall()

    const stored = await prisma.placement.findFirstOrThrow()
    expect(jsonOf(result)).toEqual({ id: stored.id })
    expect(stored).toMatchObject({
      name: PLACEMENT_NAME,
      targetShare: 65,
      monthlyPaymentCents: 50000,
      paymentDay: 5,
      status: "EN_COURS",
      notes: null,
    })
    expect(await storedStatements(stored.id)).toEqual([])
  })

  it("creates a savings placement without payment, day or target", async () => {
    const result = await createPlacementCall({
      category: "EPARGNE",
      targetShare: undefined,
      monthlyPayment: undefined,
      paymentDay: undefined,
    })

    expect(result.isError).toBeUndefined()
    expect(await prisma.placement.findFirstOrThrow()).toMatchObject({
      targetShare: null,
      monthlyPaymentCents: 0,
      paymentDay: null,
    })
  })

  it.each([
    { data: { paymentDay: undefined }, message: "send paymentDay" },
    { data: { targetShare: undefined }, message: "send targetShare" },
    { data: { category: "RETRAITE" }, message: "targetShare null" },
  ])("says what to send when the domain refuses $data", async ({ data, message }) => {
    const result = await createPlacementCall(data)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(message)
    expect(await prisma.placement.count()).toBe(0)
  })

  it("changes the monthly payment and keeps the rest", async () => {
    const id = await seedPea({ placement: { notes: "Frais réduits" } })
    const before = await storedPlacement(id)

    const result = await update("placement", id, { monthlyPayment: 450.5 })

    expect(jsonOf(result)).toEqual({ id })
    expect(await storedPlacement(id)).toEqual({
      ...before,
      monthlyPaymentCents: 45050,
      updatedAt: expect.any(Date) as unknown,
    })
  })

  it("asks to clear the target when the category no longer takes one", async () => {
    const id = await seedPea()

    const result = await update("placement", id, { category: "EPARGNE" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("targetShare null")
    expect(await storedPlacement(id)).toMatchObject({ category: "ACTIONS", targetShare: 65 })
  })

  it("returns value, paid-in and gain per year", async () => {
    const id = await seedPea({
      statements: [
        statement("2027-02-28", 2000000),
        statement("2026-12-31", 1940000, 300000),
        statement("2026-06-30", 1500000, 300000),
        statement("2024-12-31", 1200000, 50000),
        statement("2024-06-30", 1150000),
      ],
      placement: { monthlyPaymentCents: 50000, paymentDay: 5 },
    })

    const result = await fetchRecord("placement", id)

    expect(jsonOf(result)).toMatchObject({
      name: PLACEMENT_NAME,
      company: { name: "Globex Banque" },
      monthlyPayment: 500,
      nextPaymentOn: "2027-04-05",
    })
    expect(jsonOf(result)).toHaveProperty("years", [
      { year: 2027, value: 20000, paidIn: null, gain: null },
      { year: 2026, value: 19400, paidIn: 6000, gain: 1400 },
      { year: 2024, value: 12000, paidIn: 500, gain: null },
    ])
    expect(jsonOf(result)).toHaveProperty(
      "statements",
      expect.arrayContaining([
        expect.objectContaining({ on: "2026-06-30", gain: 0, hasReport: false }),
      ]),
    )
  })

  it("refuses an agent a placement whose statement carries a report", async () => {
    const id = await seedPea({ statements: [reportedStatement()] })

    const result = await remove("placement", id, PLACEMENT_NAME)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("Investissement screen")
    expect(await prisma.placement.count()).toBe(1)
    expect(await storedStatements(id)).toHaveLength(1)
  })

  it("keeps a placement whose statement receives a report meanwhile", async () => {
    const id = await seedPea({ placement: { updatedAt: new Date("2027-03-01T10:00:00Z") } })
    const concurrent = await holdReportOn(await latestStatementId(id))

    const result = await concurrent.resolveAfterCommit(remove("placement", id, PLACEMENT_NAME))

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("fetch it again")
    expect((await storedStatements(id))[0]).toMatchObject({ fileName: "rapport.pdf" })
  })

  it("deletes a placement and names its statements", async () => {
    const id = await seedPea()
    const statements = await storedStatements(id)

    const result = await remove("placement", id, PLACEMENT_NAME)

    expect(jsonOf(result)).toEqual({
      deleted: { entity: "placement", id, label: PLACEMENT_NAME },
      cascade: [{ entity: "placement-statement", ids: statements.map((line) => line.id) }],
    })
    expect(await prisma.placement.count()).toBe(0)
  })
})

describe("placement-statement", () => {
  const firstStatement = () => statement("2025-12-31", 1200000)

  const seedWithFirstStatement = () => seedPea({ statements: [firstStatement()] })

  const record = (placementId: string, data: Record<string, unknown> = {}) =>
    create("placement-statement", { placementId, on: "2026-12-31", value: 19400, ...data })

  const gainOf = async (id: string) =>
    z
      .object({ gain: z.number().nullable() })
      .parse(jsonOf(await fetchRecord("placement-statement", id))).gain

  it("records a statement with its paid-in amount", async () => {
    const placementId = await seedWithFirstStatement()

    const result = await record(placementId, { paidIn: 6000 })

    const id = await latestStatementId(placementId)
    expect(jsonOf(result)).toEqual({ id })
    expect(await storedStatements(placementId)).toMatchObject([
      { valueCents: 1940000, paidInCents: 600000 },
      { valueCents: 1200000 },
    ])
    expect(await gainOf(id)).toBe(1400)
  })

  it("leaves the gain unknown without a paid-in amount", async () => {
    const placementId = await seedWithFirstStatement()

    await record(placementId)

    const id = await latestStatementId(placementId)
    expect(await storedStatements(placementId)).toMatchObject([{ paidInCents: null }, {}])
    expect(await gainOf(id)).toBeNull()
  })

  it("refuses a paid-in amount on a first statement", async () => {
    const placementId = await seedPea({ statements: [] })

    const result = await record(placementId, { paidIn: 6000 })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("paid_in_on_first")
    expect(await storedStatements(placementId)).toEqual([])
  })

  it("reads no paid-in amount on a first statement that kept one", async () => {
    const placementId = await seedPea({ statements: [statement("2026-12-31", 1940000, 600000)] })
    const id = await latestStatementId(placementId)

    const result = await fetchRecord("placement-statement", id)

    expect(jsonOf(result)).toMatchObject({ paidIn: null, gain: null })
  })

  it("refuses a second statement on the same day", async () => {
    const placementId = await seedWithFirstStatement()

    const result = await record(placementId, { on: "2025-12-31" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("statement_date_taken")
    expect(await storedStatements(placementId)).toMatchObject([{ valueCents: 1200000 }])
  })

  it("refuses a statement in the future", async () => {
    const placementId = await seedWithFirstStatement()

    const result = await record(placementId, { on: "2027-03-16" })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("cannot be in the future")
    expect(await storedStatements(placementId)).toHaveLength(1)
  })

  it("changes one field and keeps the others, its report included", async () => {
    const placementId = await seedPea({ statements: [firstStatement(), reportedStatement()] })
    const [before] = await storedStatements(placementId)
    const id = await latestStatementId(placementId)

    const result = await update("placement-statement", id, { value: 19500 })

    expect(jsonOf(result)).toEqual({ id })
    expect((await storedStatements(placementId))[0]).toEqual({ ...before, valueCents: 1950000 })
    const fetched = await fetchRecord("placement-statement", id)
    expect(jsonOf(fetched)).toMatchObject({ hasReport: true })
    expect(textOf(fetched)).not.toContain(before?.fileKey)
  })

  it("turns a write on the placement meanwhile into a readable error", async () => {
    // Version antérieure : l'horloge figée du test rendrait sinon la même après l'écriture concurrente.
    const placementId = await seedPea({
      statements: [firstStatement()],
      placement: { updatedAt: new Date("2027-03-01T10:00:00Z") },
    })
    const id = await latestStatementId(placementId)
    const concurrent = await holdWrite((tx) =>
      tx.placement.update({ where: { id: placementId }, data: { name: "PEA Initech" } }),
    )

    const result = await concurrent.resolveAfterCommit(
      update("placement-statement", id, { value: 19500 }),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("fetch it again")
    expect(await storedStatements(placementId)).toMatchObject([{ valueCents: 1200000 }])
  })

  it("clears the paid-in amount with null", async () => {
    const placementId = await seedPea({
      statements: [firstStatement(), statement("2026-12-31", 1940000, 600000)],
    })

    await update("placement-statement", await latestStatementId(placementId), { paidIn: null })

    expect(await storedStatements(placementId)).toMatchObject([{ paidInCents: null }, {}])
  })

  it("lists the statements of a placement for one year", async () => {
    const placementId = await seedPea({
      statements: [
        firstStatement(),
        statement("2026-06-30", 1500000, 300000),
        statement("2026-12-31", 1940000, 300000),
      ],
    })

    const result = await call("finances_query", {
      entity: "placement-statement",
      filters: { placementId, year: 2026 },
    })

    expect(jsonOf(result)).toMatchObject({
      total: 2,
      rows: [
        { label: "PEA Acme · 2026-06-30", paidIn: 3000, gain: 0 },
        { label: "PEA Acme · 2026-12-31", paidIn: 3000, gain: 1400 },
      ],
    })
  })

  it("keeps a statement that receives a report meanwhile", async () => {
    const placementId = await seedPea({
      statements: [firstStatement(), statement("2026-12-31", 1940000)],
      placement: { updatedAt: new Date("2027-03-01T10:00:00Z") },
    })
    const id = await latestStatementId(placementId)
    const concurrent = await holdReportOn(id)

    const result = await concurrent.resolveAfterCommit(
      remove("placement-statement", id, "PEA Acme · 2026-12-31"),
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("fetch it again")
    expect(await storedStatements(placementId)).toHaveLength(2)
  })

  it("refuses an agent a statement that carries a report", async () => {
    const placementId = await seedPea({
      statements: [firstStatement(), reportedStatement()],
    })

    const result = await remove(
      "placement-statement",
      await latestStatementId(placementId),
      "PEA Acme · 2026-12-31",
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("Investissement screen")
    expect(await storedStatements(placementId)).toHaveLength(2)
  })

  it("keeps the last statement", async () => {
    const placementId = await seedWithFirstStatement()

    const result = await remove(
      "placement-statement",
      await latestStatementId(placementId),
      "PEA Acme · 2025-12-31",
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("last_statement")
    expect(await storedStatements(placementId)).toHaveLength(1)
  })

  it("deletes a statement by its label", async () => {
    const placementId = await seedPea({
      statements: [firstStatement(), statement("2026-12-31", 1940000, 600000)],
    })
    const id = await latestStatementId(placementId)

    const result = await remove("placement-statement", id, "PEA Acme · 2026-12-31")

    expect(jsonOf(result)).toMatchObject({ deleted: { entity: "placement-statement", id } })
    expect(await storedStatements(placementId)).toMatchObject([{ valueCents: 1200000 }])
  })
})

describe("a child that does not exist", () => {
  const MISSING_ID = "0193c0de-0000-7000-8000-000000000001"

  it.each(["loan-phase", "loan-balance", "loan-document", "placement-statement"])(
    "sends the fetch of a %s to the reads",
    async (entity) => {
      const result = await fetchRecord(entity, MISSING_ID)

      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("finances_search or finances_query")
    },
  )

  it.each([
    { entity: "loan-phase", fields: { insurance: 0 } },
    { entity: "loan-balance", fields: { balance: 0 } },
    { entity: "placement-statement", fields: { value: 19500 } },
  ])("sends the update of a $entity to the reads", async ({ entity, fields }) => {
    const result = await update(entity, MISSING_ID, fields)

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain("finances_search or finances_query")
  })
})

describe("labels", () => {
  it.each([
    "expense",
    "loan",
    "loan-phase",
    "loan-balance",
    "loan-document",
    "placement",
    "placement-statement",
    "bank-account",
    "forecast-scenario",
  ] as const)("returns no label for a malformed id (%s)", async (entity) => {
    const label = await FINANCES_ENTITY_BY_NAME[entity].labelOf("a\u0000b")

    expect(label).toBeNull()
  })
})

describe("finances tools list", () => {
  it("opens every entity from the thread", () => {
    expect([...FINANCES_ENTITY_NAMES].sort()).toEqual([...FINANCE_ENTITIES].sort())
  })

  it("publishes every entity to the assistant", () => {
    const publishable: readonly string[] = ASSISTANT_ENTITIES

    expect(FINANCES_ENTITY_NAMES.filter((name) => !publishable.includes(name))).toEqual([])
  })

  it("matches the tool list snapshot", async () => {
    const { tools } = await client().listTools()

    const contract = tools.map(({ name, title, description, inputSchema, annotations }) => ({
      name,
      title,
      description,
      inputSchema,
      annotations,
    }))
    await expect(JSON.stringify(contract, null, 2) + "\n").toMatchFileSnapshot(
      "./tools-list.snapshot.json",
    )
  })
})
