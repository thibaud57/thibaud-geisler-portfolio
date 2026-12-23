import { describe, expect, it } from "vitest"

import {
  hourlyRateCents,
  htCents,
  invoiceAmounts,
  vatCents,
  type AppliedRate,
  type InvoiceLine,
} from "./invoice-amounts"

const DAY_LINE: InvoiceLine = {
  unit: "JOUR",
  quantity: 19.5,
  dailyRate: 600,
  vatRateBp: 2000,
  vatBaseCents: null,
}

const HOUR_LINE: InvoiceLine = {
  unit: "HEURE",
  quantity: 30.25,
  dailyRate: 600,
  vatRateBp: null,
  vatBaseCents: null,
}

const RATE: AppliedRate = { contributionRateBp: 2580, taxProvisionRateBp: 1000 }

describe("htCents", () => {
  it("computes the day total from hundredths of a quantity", () => {
    const halfDay = { ...DAY_LINE, quantity: 0.5 }

    expect(htCents(DAY_LINE)).toBe(1170000)
    expect(htCents(halfDay)).toBe(30000)
  })

  it("rounds a quantity whose hundredths are not exact in floating point", () => {
    const line = { ...DAY_LINE, quantity: 8.2 }

    expect(htCents(line)).toBe(492000)
  })

  it("rounds the hourly rate then the hour total to the cent", () => {
    expect(hourlyRateCents(600)).toBe(8571)
    expect(htCents(HOUR_LINE)).toBe(259273)
  })
})

describe("vatCents", () => {
  it.each([
    { label: "a null rate", vatRateBp: null, vatBaseCents: null, ht: 1170000, expected: 0 },
    { label: "a zero rate", vatRateBp: 0, vatBaseCents: null, ht: 1170000, expected: 0 },
    {
      label: "a rate on the whole total",
      vatRateBp: 2000,
      vatBaseCents: null,
      ht: 1170000,
      expected: 234000,
    },
    {
      label: "a rate on a mixed base",
      vatRateBp: 2000,
      vatBaseCents: 500000,
      ht: 1170000,
      expected: 100000,
    },
  ])("returns $expected for $label", ({ vatRateBp, vatBaseCents, ht, expected }) => {
    const line = { vatRateBp, vatBaseCents }

    expect(vatCents(ht, line)).toBe(expected)
  })
})

describe("invoiceAmounts", () => {
  it("leaves the total with tax empty under the VAT exemption", () => {
    const exempt = { ...DAY_LINE, vatRateBp: null }
    const autoliquidated = { ...DAY_LINE, vatRateBp: 0 }

    expect(invoiceAmounts(exempt, RATE).ttcCents).toBeNull()
    expect(invoiceAmounts(autoliquidated, RATE).ttcCents).toBe(1170000)
    expect(invoiceAmounts(DAY_LINE, RATE).ttcCents).toBe(1404000)
  })

  it("rounds contributions to the euro and keeps the provision to the cent", () => {
    const amounts = invoiceAmounts(DAY_LINE, RATE)

    expect(amounts.deductions).toEqual({
      kind: "computed",
      contributionsCents: 301900,
      netAfterContributionsCents: 868100,
      taxProvisionCents: 117000,
      netCents: 751100,
    })
  })

  it("rounds the provision of an uneven total to the cent", () => {
    const amounts = invoiceAmounts(HOUR_LINE, RATE)

    expect(amounts.deductions).toMatchObject({ taxProvisionCents: 25927 })
  })

  it("reports a missing rate instead of zero deductions", () => {
    const amounts = invoiceAmounts(DAY_LINE, null)

    expect(amounts.deductions).toEqual({ kind: "rate_missing" })
    expect(amounts.htCents).toBe(1170000)
    expect(amounts.vatCents).toBe(234000)
  })

  it("gives the hourly rate only for an hourly line", () => {
    expect(invoiceAmounts(DAY_LINE, RATE).hourlyRateCents).toBeNull()
    expect(invoiceAmounts(HOUR_LINE, RATE).hourlyRateCents).toBe(8571)
  })
})
