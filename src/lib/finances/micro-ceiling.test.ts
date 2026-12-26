import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { rateWithCeiling } from "@/testing/finances"

import { ceilingShare, microCeilingCents } from "./micro-ceiling"

describe("microCeilingCents", () => {
  const rates = [
    rateWithCeiling(),
    rateWithCeiling({ validFrom: isoDayToDate("2026-07-01"), microCeilingCents: null }),
  ]

  it("keeps the last ceiling entered by December 31, past a later rate without one", () => {
    const ceiling = microCeilingCents(rates, 2027)

    expect(ceiling).toBe(8_360_000)
  })

  it("counts a ceiling dated December 31 for its year", () => {
    const later = rateWithCeiling({
      validFrom: isoDayToDate("2027-12-31"),
      microCeilingCents: 9_000_000,
    })

    const ceiling = microCeilingCents([later, ...rates], 2027)

    expect(ceiling).toBe(9_000_000)
  })

  it.each([
    ["a year before the first ceiling", rates, 2025],
    ["no rate at all", [], 2027],
  ])("has no ceiling for %s", (_case, entered, year) => {
    const ceiling = microCeilingCents(entered, year)

    expect(ceiling).toBeNull()
  })
})

describe("ceilingShare", () => {
  it.each([
    [6_030_000, 8_360_000, "success"],
    [900, 1000, "success"],
    [910, 1000, "warning"],
    [1000, 1000, "warning"],
    [1010, 1000, "destructive"],
  ] as const)("rates %i cents out of %i as %s", (cents, ceiling, tone) => {
    const share = ceilingShare(cents, ceiling)

    expect(share).toEqual({ share: cents / ceiling, tone })
  })

  it("has no share without a ceiling", () => {
    const share = ceilingShare(6_030_000, null)

    expect(share).toBeNull()
  })
})
