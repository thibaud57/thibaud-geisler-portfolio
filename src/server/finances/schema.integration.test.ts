import { beforeEach, describe, expect, it } from "vitest"

import { checkViolation, constraintViolation } from "@/testing/matchers"
import {
  prisma,
  resetDatabase,
  seedCompanyId,
  seedExpense,
  seedLoan,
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
