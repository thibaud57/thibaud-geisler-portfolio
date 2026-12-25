import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { companyIdSchema } from "@/lib/ids"
import type { ExpenseInput } from "@/lib/schemas/expense"
import { lockRow } from "@/server/record-version"
import {
  holdWrite,
  prisma,
  resetDatabase,
  seedCompany,
  seedExpense,
  seedPurchase,
  storedRecordVersion,
} from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"

import { createExpense, deleteExpense, updateExpense } from "./expenses"

function expenseInput(overrides: Partial<ExpenseInput> = {}): ExpenseInput {
  return {
    name: "Assurance habitation",
    companyId: null,
    usage: "PERSO",
    category: "ASSURANCE",
    frequency: "MENSUEL",
    amountCents: 3000,
    firstChargeOn: isoDayToDate("2026-10-20"),
    endsOn: null,
    notes: null,
    ...overrides,
  }
}

const storedExpense = (id: string) => prisma.expense.findUniqueOrThrow({ where: { id } })

beforeEach(() => resetDatabase(FINANCE_TEST_TABLES))

describe("createExpense", () => {
  it("creates an expense linked to a company", async () => {
    const company = await seedCompany({ name: "Acme Cloud" })
    const companyId = companyIdSchema.parse(company.id)

    const result = await createExpense(expenseInput({ companyId }))

    const stored = await prisma.expense.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject({ name: "Assurance habitation", companyId, amountCents: 3000 })
  })

  it("refuses a company that does not exist", async () => {
    const companyId = companyIdSchema.parse("missing")

    const result = await createExpense(expenseInput({ companyId }))

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
  })
})

describe("updateExpense", () => {
  it("updates an expense", async () => {
    const id = await seedExpense()
    const version = await storedRecordVersion(storedExpense(id))

    const result = await updateExpense(id, expenseInput(), version)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedExpense(id)).toMatchObject(expenseInput())
  })

  it("refuses a stale version", async () => {
    const id = await seedExpense()
    const version = await storedRecordVersion(storedExpense(id))
    await updateExpense(id, expenseInput({ amountCents: 4000 }))

    const result = await updateExpense(id, expenseInput({ amountCents: 5000 }), version)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedExpense(id)).amountCents).toBe(4000)
  })

  it("refuses to turn an expense personal while purchases point to it", async () => {
    const id = await seedExpense()
    await seedPurchase({ expenseId: id })

    const result = await updateExpense(id, expenseInput({ usage: "PERSO" }))

    expect(result).toEqual({ ok: false, error: { code: "usage_has_purchases" } })
    expect((await storedExpense(id)).usage).toBe("PRO")
  })

  it("counts a purchase tied while the expense turns personal", async () => {
    const id = await seedExpense()
    const purchaseId = await seedPurchase()
    const attachment = await holdWrite(async (tx) => {
      await lockRow(tx, "Expense", id)
      await tx.purchase.update({ where: { id: purchaseId }, data: { expenseId: id } })
    })

    const result = await attachment.resolveAfterCommit(
      updateExpense(id, expenseInput({ usage: "PERSO" })),
    )

    expect(result).toEqual({ ok: false, error: { code: "usage_has_purchases" } })
    expect((await storedExpense(id)).usage).toBe("PRO")
  })

  it("refuses a company that does not exist", async () => {
    const id = await seedExpense()
    const companyId = companyIdSchema.parse("missing")

    const result = await updateExpense(id, expenseInput({ companyId }))

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
  })
})

describe("deleteExpense", () => {
  it("deletes an expense", async () => {
    const id = await seedExpense()

    const result = await deleteExpense(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.expense.count()).toBe(0)
  })
})
