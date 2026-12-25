import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/r2", () => ({ adminR2: { send: vi.fn() }, R2_ADMIN_BUCKET: "test-admin-bucket" }))

import { budgetIndicators, budgetRows, toExpenseRow } from "@/lib/finances/budget-views"
import {
  prisma,
  resetDatabase,
  seedCompanyId,
  seedExpense,
  seedGlobex,
  seedPurchase,
  storedRecordVersion,
} from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"
import { updatePurchase } from "@/server/comptabilite/purchases"

import { findBudgetForAdmin } from "./finances"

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
})
