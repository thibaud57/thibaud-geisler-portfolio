import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({ adminR2: { send: vi.fn() }, R2_ADMIN_BUCKET: "test-admin-bucket" }))

import {
  budgetIndicators,
  budgetRows,
  loanRowSubtitle,
  rowAmountCents,
  rowCharge,
  rowFacts,
  toExpenseRow,
  viewRows,
} from "@/lib/finances/budget-views"
import { loanEnd } from "@/lib/finances/loan-projection"
import { balanceChartPoints, loanFooter, loanIndicators } from "@/lib/finances/loan-views"
import { loanStatus } from "@/lib/finances/loans"
import {
  prisma,
  resetDatabase,
  seedCompanyId,
  seedExpense,
  seedGlobex,
  seedLoan,
  seedPlacement,
  seedPurchase,
  storedRecordVersion,
} from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"
import { updatePurchase } from "@/server/comptabilite/purchases"
import { saveLoanPhase } from "@/server/finances/loans"

import { findBudgetForAdmin, findLoansForAdmin } from "./finances"

const NOW = new Date("2027-03-15T12:00:00Z")
const TODAY = new Date("2027-03-15")

const seedInsurance = () =>
  seedExpense({
    name: "Assurance habitation",
    usage: "PERSO",
    category: "ASSURANCE",
    amountCents: 3000,
    firstChargeOn: new Date("2026-10-20"),
  })

beforeEach(() => resetDatabase(FINANCE_TEST_TABLES))

describe("findBudgetForAdmin", () => {
  it("reads expenses with their company", async () => {
    const companyId = await seedCompanyId({ slug: "acme-cloud", name: "Acme Cloud" })
    const id = await seedExpense({ companyId, notes: "Offre annuelle à comparer" })
    const version = await storedRecordVersion(prisma.expense.findUniqueOrThrow({ where: { id } }))

    const { expenses } = await findBudgetForAdmin(NOW)

    expect(expenses).toEqual([
      {
        id,
        version,
        name: "Hébergement web",
        company: { id: companyId, name: "Acme Cloud", logoFilename: null },
        usage: "PRO",
        category: "LOGICIEL",
        frequency: "MENSUEL",
        amountCents: 10800,
        firstChargeOn: new Date("2026-09-01"),
        endsOn: null,
        notes: "Offre annuelle à comparer",
        purchases: [],
      },
    ])
  })

  it("sorts expense names in French, accents included", async () => {
    await seedExpense({ name: "Taxe foncière" })
    await seedExpense({ name: "Électricité" })
    await seedExpense({ name: "Courses" })

    const { expenses } = await findBudgetForAdmin(NOW)

    expect(expenses.map(({ name }) => name)).toEqual(["Courses", "Électricité", "Taxe foncière"])
  })

  it("offers every company to the form", async () => {
    const globexId = await seedGlobex()
    const acmeId = await seedCompanyId({
      slug: "acme-cloud",
      name: "Acme Cloud",
      types: ["FOURNISSEUR"],
    })

    const { companies } = await findBudgetForAdmin(NOW)

    expect(companies).toEqual([
      { id: acmeId, name: "Acme Cloud", types: ["FOURNISSEUR"] },
      { id: globexId, name: "Globex", types: [] },
    ])
  })

  it("reads the three expenses of scenario 1 with their totals", async () => {
    await seedInsurance()
    await seedExpense()
    await seedExpense({
      name: "Charges de copropriété",
      usage: "PERSO",
      category: "LOGEMENT",
      frequency: "TRIMESTRIEL",
      amountCents: 24000,
      firstChargeOn: new Date("2026-01-31"),
    })

    const { expenses } = await findBudgetForAdmin(NOW)

    const rows = expenses.map(toExpenseRow)
    expect(budgetIndicators("all", rows, TODAY).monthlyCents).toBe(21800)
    expect(budgetIndicators("perso", rows, TODAY).monthlyCents).toBe(11000)
  })

  it("keeps an ended expense out of every total", async () => {
    await seedInsurance()
    await seedExpense({
      name: "Salle de sport",
      usage: "PERSO",
      category: "LOISIRS",
      amountCents: 3000,
      endsOn: new Date("2027-02-28"),
    })

    const { expenses } = await findBudgetForAdmin(NOW)

    expect(expenses.map(({ name }) => name)).toEqual(["Assurance habitation", "Salle de sport"])
    expect(budgetIndicators("all", expenses.map(toExpenseRow), TODAY)).toMatchObject({
      monthlyCents: 3000,
      yearlyCents: 36000,
      vitalCents: 3000,
    })
  })

  it("moves a purchase from the one-off ones to its budget line", async () => {
    const expenseId = await seedExpense()
    const billId = await seedPurchase({ label: "Hébergement, mars", supplier: "Acme Cloud" })
    const screenId = await seedPurchase()
    await updatePurchase(billId, { expenseId }, null, NOW)

    const budget = await findBudgetForAdmin(NOW)

    const rows = budgetRows(budget, TODAY)
    expect(rows.map(({ id }) => id)).toEqual([expenseId, screenId])
    expect(budget.expenses[0]?.purchases).toEqual([{ id: billId, label: "Hébergement, mars" }])
    expect(budgetIndicators("all", rows, TODAY).monthlyCents).toBe(10800)
  })

  it("drops a suspended loan out of the monthly cost until it resumes", async () => {
    await seedInsurance()
    const id = await seedLoan()
    await saveLoanPhase(id, null, {
      nature: "SUSPENSION",
      startsOn: new Date("2027-04-01"),
      endsOn: new Date("2027-09-30"),
      rateBp: 0,
      paymentCents: 0,
      insuranceCents: 0,
    })
    const readOn = new Date("2027-04-15")

    const budget = await findBudgetForAdmin(new Date("2027-04-15T12:00:00Z"))

    const rows = budgetRows(budget, readOn)
    const [loan] = budget.loans
    expect(loan?.phases).toHaveLength(3)
    expect(loan && loanStatus(loan, readOn)).toBe("SUSPENDU")
    expect(loan && loanEnd(loan)).toEqual({ kind: "computed", on: new Date("2028-09-10") })
    expect(loan && loanRowSubtitle(loan, readOn)).toBe("Reprend en octobre 2027")
    expect(viewRows("prets", rows).map((row) => rowAmountCents(row, readOn))).toEqual([0])
    expect(budgetIndicators("all", rows, readOn)).toMatchObject({
      monthlyCents: 3000,
      vitalCents: 3000,
    })
  })

  it("lists a granted loan in Dettes and counts it nowhere", async () => {
    await seedInsurance()
    await seedLoan({
      loan: {
        name: "Avance",
        kind: "ENTRE_PROCHES",
        direction: "PRETE",
        counterpartyName: "Jane Doe",
        capitalCents: 200000,
      },
      balances: [{ on: new Date("2027-03-10"), balanceCents: 200000 }],
    })

    const [{ loans }, budget] = await Promise.all([findLoansForAdmin(), findBudgetForAdmin(NOW)])

    const rows = budgetRows(budget, TODAY)
    expect(loans.map(({ name }) => name)).toEqual(["Avance"])
    expect(loanIndicators(loans, TODAY)).toBeNull()
    expect(loanFooter(loans, TODAY)).toEqual({ owedCents: 0, monthlyCents: 0 })
    expect(balanceChartPoints(loans, TODAY)).toEqual([])
    expect(rows.map(({ kind }) => kind)).toEqual(["expense"])
    expect(budgetIndicators("all", rows, TODAY)).toMatchObject({
      monthlyCents: 3000,
      vitalCents: 3000,
    })
  })

  it("lists the running payment in the budget, outside the vital minimum", async () => {
    await seedInsurance()
    await seedPlacement()
    await seedPlacement({
      placement: {
        name: "Or",
        category: "OR",
        status: "EN_PAUSE",
        monthlyPaymentCents: 10000,
        companyId: await seedCompanyId({ slug: "initech", name: "Initech Assurances" }),
      },
      statements: [],
    })

    const budget = await findBudgetForAdmin(NOW)

    const rows = budgetRows(budget, TODAY)
    const payments = viewRows("versements", rows)
    expect(payments.map((row) => rowFacts(row).name)).toEqual(["ETF Monde"])
    expect(payments.map((row) => rowCharge(row, TODAY))).toEqual([
      { on: new Date("2027-03-15"), amountCents: 30000 },
    ])
    expect(budgetIndicators("all", rows, TODAY)).toMatchObject({
      monthlyCents: 33000,
      vitalCents: 3000,
    })
  })
})
