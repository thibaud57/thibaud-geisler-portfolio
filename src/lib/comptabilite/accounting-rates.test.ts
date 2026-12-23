import { describe, expect, it } from "vitest"

import { rateAt, rateDateOf, type DatedRate } from "./accounting-rates"

const ACRE_RATE: DatedRate = {
  validFrom: new Date("2027-01-01T00:00:00Z"),
  contributionRateBp: 1290,
  withAcre: true,
  taxProvisionRateBp: 1000,
}

const FULL_RATE: DatedRate = {
  validFrom: new Date("2028-01-01T00:00:00Z"),
  contributionRateBp: 2580,
  withAcre: false,
  taxProvisionRateBp: 1000,
}

describe("rateAt", () => {
  it("picks the latest rate in force on a date", () => {
    const rates = [FULL_RATE, ACRE_RATE]

    expect(rateAt(rates, new Date("2027-12-31T00:00:00Z"))).toBe(ACRE_RATE)
    expect(rateAt(rates, new Date("2028-01-01T00:00:00Z"))).toBe(FULL_RATE)
    expect(rateAt(rates, new Date("2026-12-31T00:00:00Z"))).toBeNull()
  })
})

describe("rateDateOf", () => {
  it("applies the rate at payment, else at the due date", () => {
    const paid = {
      issuedOn: new Date("2027-12-01T00:00:00Z"),
      paidOn: new Date("2028-01-10T00:00:00Z"),
    }
    const unpaid = { issuedOn: new Date("2027-11-20T00:00:00Z"), paidOn: null }

    expect(rateDateOf(paid)).toEqual(new Date("2028-01-10T00:00:00Z"))
    expect(rateDateOf(unpaid)).toEqual(new Date("2027-12-20T00:00:00Z"))
  })
})
