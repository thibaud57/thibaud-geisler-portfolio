import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { bankAccountSchema } from "./bank-account"

const validInput = {
  name: "Compte courant",
  companyId: "company-1",
  kind: "PERSO",
  balanceCents: "5600",
  balanceOn: "2027-03-10",
  notes: "",
}

describe("bankAccountSchema", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2027-03-15T10:00:00Z"))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("accepts a negative balance", () => {
    const result = bankAccountSchema.parse({ ...validInput, balanceCents: "-120,50" })

    expect(result.balanceCents).toBe(-12050)
  })

  it("rejects a statement date in the future", () => {
    const result = bankAccountSchema.safeParse({ ...validInput, balanceOn: "2027-03-16" })

    expect(result.error?.issues.map(({ path }) => path)).toEqual([["balanceOn"]])
  })
})
