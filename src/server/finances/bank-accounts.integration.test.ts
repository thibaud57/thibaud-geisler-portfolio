import { beforeEach, describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { companyIdSchema } from "@/lib/ids"
import type { BankAccountInput } from "@/lib/schemas/bank-account"
import {
  prisma,
  resetDatabase,
  seedBankAccount,
  seedCompany,
  storedRecordVersion,
} from "@/testing/prisma"
import { FINANCE_TEST_TABLES } from "@/testing/test-tables"

import { createBankAccount, deleteBankAccount, updateBankAccount } from "./bank-accounts"

async function accountInput(overrides: Partial<BankAccountInput> = {}): Promise<BankAccountInput> {
  const company = await seedCompany()
  return {
    name: "Compte pro",
    companyId: companyIdSchema.parse(company.id),
    kind: "PRO",
    balanceCents: 2140000,
    balanceOn: isoDayToDate("2027-03-15"),
    notes: null,
    ...overrides,
  }
}

const storedAccount = (id: string) => prisma.bankAccount.findUniqueOrThrow({ where: { id } })

beforeEach(() => resetDatabase(FINANCE_TEST_TABLES))

describe("createBankAccount", () => {
  it("creates an account", async () => {
    const input = await accountInput()

    const result = await createBankAccount(input)

    const stored = await prisma.bankAccount.findFirstOrThrow()
    expect(result).toEqual({ ok: true, value: { id: stored.id } })
    expect(stored).toMatchObject(input)
  })

  it("refuses a company that does not exist", async () => {
    const input = await accountInput({ companyId: companyIdSchema.parse("missing") })

    const result = await createBankAccount(input)

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
  })
})

describe("updateBankAccount", () => {
  it("replaces the balance and its date", async () => {
    const id = await seedBankAccount()
    const version = await storedRecordVersion(storedAccount(id))
    const input = await accountInput({ balanceCents: 460000 })

    const result = await updateBankAccount(id, input, version)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedAccount(id)).toMatchObject({
      balanceCents: 460000,
      balanceOn: isoDayToDate("2027-03-15"),
    })
    expect(await prisma.bankAccount.count()).toBe(1)
  })

  it("refuses a stale version", async () => {
    const id = await seedBankAccount()
    const version = await storedRecordVersion(storedAccount(id))
    const input = await accountInput({ balanceCents: 460000 })
    await updateBankAccount(id, input)

    const result = await updateBankAccount(id, { ...input, balanceCents: 100000 }, version)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedAccount(id)).balanceCents).toBe(460000)
  })

  it("refuses a company that does not exist and leaves the account untouched", async () => {
    const id = await seedBankAccount()
    const before = await storedAccount(id)
    const input = await accountInput({ companyId: companyIdSchema.parse("missing") })

    const result = await updateBankAccount(id, input)

    expect(result).toEqual({ ok: false, error: { code: "company_not_found" } })
    expect(await storedAccount(id)).toEqual(before)
  })
})

describe("deleteBankAccount", () => {
  it("deletes an account", async () => {
    const id = await seedBankAccount()

    const result = await deleteBankAccount(id)

    expect(result).toEqual({ ok: true, value: true })
    expect(await prisma.bankAccount.count()).toBe(0)
  })
})
