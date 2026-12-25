import { beforeEach, describe, expect, it } from "vitest"

import { checkViolation } from "@/testing/matchers"
import {
  prisma,
  resetDatabase,
  seedCompanyId,
  seedExpense,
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
