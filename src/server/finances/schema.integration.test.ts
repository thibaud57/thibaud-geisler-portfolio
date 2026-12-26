import { beforeEach, describe, expect, it } from "vitest"

import { checkViolation, constraintViolation } from "@/testing/matchers"
import {
  prisma,
  resetDatabase,
  seedBankAccount,
  seedCompanyId,
  seedExpense,
  seedForecastAdjustment,
  seedForecastScenario,
  seedLoan,
  seedPlacement,
  seedPurchase,
  storedPurchase,
} from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"

beforeEach(() => resetDatabase(FINANCE_TEST_TABLES))

describe("expense constraints", () => {
  it("rejects an amount that is not positive", async () => {
    const creation = seedExpense({ amountCents: 0 })

    await expect(creation).rejects.toMatchObject(checkViolation("Expense_amountCents_check"))
  })

  it("rejects an end before the first charge", async () => {
    const creation = seedExpense({ endsOn: new Date("2026-08-31") })

    await expect(creation).rejects.toMatchObject(checkViolation("Expense_endsOn_check"))
  })

  it("accepts an end without a first charge", async () => {
    const creation = seedExpense({ firstChargeOn: null, endsOn: new Date("2026-08-31") })

    await expect(creation).resolves.toBeDefined()
  })

  it("keeps a company an expense points to", async () => {
    const companyId = await seedCompanyId()
    await seedExpense({ companyId })

    const deletion = prisma.company.delete({ where: { id: companyId } })

    await expect(deletion).rejects.toMatchObject({ code: "P2003" })
  })

  it("frees its purchases when an expense is deleted", async () => {
    const expenseId = await seedExpense()
    const purchaseId = await seedPurchase({ expenseId })

    await prisma.expense.delete({ where: { id: expenseId } })

    expect(await storedPurchase(purchaseId)).toMatchObject({ expenseId: null })
  })
})

const rejectedBy = (constraint: string) => ({
  status: "rejected",
  reason: checkViolation(constraint),
})

describe("loan constraints", () => {
  it("wants exactly one counterparty", async () => {
    const companyId = await seedCompanyId()

    const creations = await Promise.allSettled([
      seedLoan({ loan: { companyId: null } }),
      seedLoan({ loan: { companyId, counterpartyName: "Jane Doe" } }),
      seedLoan({ loan: { counterpartyName: "   " } }),
    ])

    expect(creations).toMatchObject(Array(3).fill(rejectedBy("Loan_counterparty_check")))
  })

  it("rejects loan amounts and days out of range", async () => {
    const counterpartyName = "Jane Doe"

    const creations = await Promise.allSettled([
      seedLoan({ loan: { counterpartyName, capitalCents: 0 } }),
      seedLoan({ loan: { counterpartyName, chargeDay: 0 } }),
      seedLoan({ loan: { counterpartyName, chargeDay: 32 } }),
    ])

    expect(creations).toMatchObject([
      rejectedBy("Loan_capitalCents_check"),
      rejectedBy("Loan_chargeDay_check"),
      rejectedBy("Loan_chargeDay_check"),
    ])
  })

  it("rejects a phase that ends before it starts, a rate above 100 % and a paid suspension", async () => {
    const phase = {
      loanId: await seedLoan(),
      nature: "AMORTISSEMENT",
      startsOn: new Date("2027-04-01"),
      rateBp: 0,
      paymentCents: 25000,
    } as const

    const creations = await Promise.allSettled([
      prisma.loanPhase.create({ data: { ...phase, endsOn: new Date("2027-03-31") } }),
      prisma.loanPhase.create({ data: { ...phase, rateBp: 10001 } }),
      prisma.loanPhase.create({ data: { ...phase, nature: "SUSPENSION" } }),
    ])

    expect(creations).toMatchObject([
      rejectedBy("LoanPhase_endsOn_check"),
      rejectedBy("LoanPhase_rateBp_check"),
      rejectedBy("LoanPhase_suspension_check"),
    ])
  })

  it("rejects a negative payment and a negative insurance", async () => {
    const phase = {
      loanId: await seedLoan(),
      nature: "AMORTISSEMENT",
      startsOn: new Date("2027-04-01"),
      rateBp: 0,
      paymentCents: 25000,
    } as const

    const creations = await Promise.allSettled([
      prisma.loanPhase.create({ data: { ...phase, paymentCents: -1 } }),
      prisma.loanPhase.create({ data: { ...phase, insuranceCents: -1 } }),
    ])

    expect(creations).toMatchObject([
      rejectedBy("LoanPhase_paymentCents_check"),
      rejectedBy("LoanPhase_insuranceCents_check"),
    ])
  })

  it("rejects a negative balance and an empty document", async () => {
    const loanId = await seedLoan()

    const creations = await Promise.allSettled([
      prisma.loanBalance.create({
        data: { loanId, on: new Date("2027-04-10"), balanceCents: -1 },
      }),
      prisma.loanDocument.create({
        data: { loanId, fileKey: "freelance/finances/dettes/vide.pdf", fileName: "v.pdf", size: 0 },
      }),
    ])

    expect(creations).toMatchObject([
      rejectedBy("LoanBalance_balanceCents_check"),
      rejectedBy("LoanDocument_size_check"),
    ])
  })

  it("keeps one balance per day", async () => {
    const loanId = await seedLoan()

    const creation = prisma.loanBalance.create({
      data: { loanId, on: new Date("2027-03-10"), balanceCents: 270000 },
    })

    await expect(creation).rejects.toMatchObject(
      constraintViolation("P2002", "LoanBalance_loanId_on_key"),
    )
  })

  it("removes phases, balances and documents with their loan", async () => {
    const loanId = await seedLoan()
    await prisma.loanDocument.create({
      data: {
        loanId,
        fileKey: "freelance/finances/dettes/offre.pdf",
        fileName: "Offre de prêt.pdf",
        size: 1024,
      },
    })

    await prisma.loan.delete({ where: { id: loanId } })

    const remaining = await Promise.all([
      prisma.loanPhase.count(),
      prisma.loanBalance.count(),
      prisma.loanDocument.count(),
    ])
    expect(remaining).toEqual([0, 0, 0])
  })

  it("keeps a company a loan points to", async () => {
    const companyId = await seedCompanyId()
    await seedLoan({ loan: { companyId } })

    const deletion = prisma.company.delete({ where: { id: companyId } })

    await expect(deletion).rejects.toMatchObject(
      constraintViolation("P2003", "Loan_companyId_fkey"),
    )
  })
})

describe("placement constraints", () => {
  it("rejects amounts, targets and days out of range", async () => {
    const companyId = await seedCompanyId()
    const placementId = await seedPlacement({ placement: { companyId } })
    const statement = { placementId, on: new Date("2027-01-31"), valueCents: 1900000 }

    const creations = await Promise.allSettled([
      prisma.placementStatement.create({ data: { ...statement, valueCents: -1 } }),
      prisma.placementStatement.create({
        data: {
          ...statement,
          fileKey: "freelance/finances/placements/vide.pdf",
          fileName: "v.pdf",
          size: 0,
        },
      }),
      seedPlacement({ placement: { companyId, monthlyPaymentCents: -1 } }),
      seedPlacement({ placement: { companyId, targetShare: 0 } }),
      seedPlacement({ placement: { companyId, targetShare: 101 } }),
      seedPlacement({ placement: { companyId, paymentDay: 32 } }),
    ])

    expect(creations).toMatchObject([
      rejectedBy("PlacementStatement_valueCents_check"),
      rejectedBy("PlacementStatement_size_check"),
      rejectedBy("Placement_monthlyPaymentCents_check"),
      rejectedBy("Placement_targetShare_check"),
      rejectedBy("Placement_targetShare_check"),
      rejectedBy("Placement_paymentDay_range_check"),
    ])
  })

  it("wants a payment day with a monthly payment", async () => {
    const creation = seedPlacement({ placement: { paymentDay: null } })

    await expect(creation).rejects.toMatchObject(checkViolation("Placement_paymentDay_check"))
  })

  it.each([
    ["an invested placement without a target", { category: "ACTIONS", targetShare: null }],
    ["savings with a target", { category: "EPARGNE", targetShare: 10 }],
    ["retirement with a target", { category: "RETRAITE", targetShare: 10 }],
  ] as const)("rejects %s", async (_case, placement) => {
    const creation = seedPlacement({ placement })

    await expect(creation).rejects.toMatchObject(
      checkViolation("Placement_targetShare_category_check"),
    )
  })

  it.each(["EPARGNE", "RETRAITE"] as const)("accepts %s without a target", async (category) => {
    const creation = seedPlacement({ placement: { category, targetShare: null } })

    await expect(creation).resolves.toBeDefined()
  })

  it("accepts a negative paid-in amount", async () => {
    const placementId = await seedPlacement()

    const creation = prisma.placementStatement.create({
      data: { placementId, on: new Date("2027-01-31"), valueCents: 1700000, paidInCents: -150000 },
    })

    await expect(creation).resolves.toMatchObject({ paidInCents: -150000 })
  })

  it("refuses a half-filled report", async () => {
    const placementId = await seedPlacement()

    const creation = prisma.placementStatement.create({
      data: {
        placementId,
        on: new Date("2027-01-31"),
        valueCents: 1900000,
        fileKey: "freelance/finances/placements/releve.pdf",
        size: 1024,
      },
    })

    await expect(creation).rejects.toMatchObject(checkViolation("PlacementStatement_file_check"))
  })

  it("keeps one statement per day", async () => {
    const placementId = await seedPlacement()

    const creation = prisma.placementStatement.create({
      data: { placementId, on: new Date("2026-12-31"), valueCents: 1900000 },
    })

    await expect(creation).rejects.toMatchObject(
      constraintViolation("P2002", "PlacementStatement_placementId_on_key"),
    )
  })

  it("removes its statements with a placement", async () => {
    const placementId = await seedPlacement()

    await prisma.placement.delete({ where: { id: placementId } })

    expect(await prisma.placementStatement.count()).toBe(0)
  })

  it("keeps a company a placement points to", async () => {
    const companyId = await seedCompanyId()
    await seedPlacement({ placement: { companyId } })

    const deletion = prisma.company.delete({ where: { id: companyId } })

    await expect(deletion).rejects.toMatchObject(
      constraintViolation("P2003", "Placement_companyId_fkey"),
    )
  })
})

describe("bank account constraints", () => {
  it("keeps a company a bank account points to", async () => {
    const companyId = await seedCompanyId()
    await seedBankAccount({ companyId })

    const deletion = prisma.company.delete({ where: { id: companyId } })

    await expect(deletion).rejects.toMatchObject(
      constraintViolation("P2003", "BankAccount_companyId_fkey"),
    )
  })
})

describe("forecast constraints", () => {
  it("keeps one adjustment per month", async () => {
    await seedForecastAdjustment()

    const creation = seedForecastAdjustment()

    await expect(creation).rejects.toMatchObject(
      constraintViolation("P2002", "ForecastAdjustment_month_key"),
    )
  })

  it("rejects quarter days and non-positive rates", async () => {
    const creations = await Promise.allSettled([
      seedForecastAdjustment({ month: new Date("2027-04-01"), days: 12.25 }),
      seedForecastAdjustment({ month: new Date("2027-05-01"), days: -0.5 }),
      seedForecastAdjustment({ month: new Date("2027-06-01"), dailyRate: 0 }),
      seedForecastScenario({ dailyRate: 0 }),
    ])

    expect(creations).toMatchObject([
      rejectedBy("ForecastAdjustment_days_check"),
      rejectedBy("ForecastAdjustment_days_check"),
      rejectedBy("ForecastAdjustment_dailyRate_check"),
      rejectedBy("ForecastScenario_dailyRate_check"),
    ])
  })

  it("bounds days per week and leave days", async () => {
    const creations = await Promise.allSettled([
      seedForecastScenario({ daysPerWeek: 0 }),
      seedForecastScenario({ daysPerWeek: 5.5 }),
      seedForecastScenario({ daysPerWeek: 2.25 }),
      seedForecastScenario({ workingDays: 0, leaveDays: 0 }),
      seedForecastScenario({ leaveDays: -1 }),
      seedForecastScenario({ leaveDays: 219 }),
    ])

    expect(creations).toMatchObject([
      rejectedBy("ForecastScenario_daysPerWeek_check"),
      rejectedBy("ForecastScenario_daysPerWeek_check"),
      rejectedBy("ForecastScenario_daysPerWeek_check"),
      rejectedBy("ForecastScenario_workingDays_check"),
      rejectedBy("ForecastScenario_leaveDays_check"),
      rejectedBy("ForecastScenario_leaveDays_check"),
    ])
  })
})
