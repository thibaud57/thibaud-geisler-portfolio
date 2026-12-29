import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { rateWithCeiling } from "@/testing/finances"

import { ceilingShare, microCeilingCents } from "./micro-ceiling"

describe("microCeilingCents", () => {
  const rates = [
    rateWithCeiling(),
    rateWithCeiling({ validFrom: isoDayToDate("2026-07-01"), microCeilingCents: null }),
  ]

  const lastDayOfYear = rateWithCeiling({
    validFrom: isoDayToDate("2027-12-31"),
    microCeilingCents: 9_000_000,
  })

  it.each([
    {
      title: "keeps the last ceiling entered by December 31, past a later rate without one",
      entered: rates,
      year: 2027,
      expected: 8_360_000,
    },
    {
      title: "counts a ceiling dated December 31 for its year",
      entered: [lastDayOfYear, ...rates],
      year: 2027,
      expected: 9_000_000,
    },
    {
      title: "has no ceiling for a year before the first ceiling",
      entered: rates,
      year: 2025,
      expected: null,
    },
    { title: "has no ceiling for no rate at all", entered: [], year: 2027, expected: null },
  ])("$title", ({ entered, year, expected }) => {
    const ceiling = microCeilingCents(entered, year)

    expect(ceiling).toBe(expected)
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
