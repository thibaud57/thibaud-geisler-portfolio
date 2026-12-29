import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { rateWithCeiling, scenarioLine, TODAY } from "@/testing/finances"

import { scenarioFigures } from "./scenarios"

const RATES = [rateWithCeiling()]

describe("scenarioFigures", () => {
  it("figures three days a week for the following year", () => {
    const figures = scenarioFigures(scenarioLine(), RATES, TODAY)

    expect(figures).toEqual({
      year: 2028,
      days: 116,
      revenueCents: 6_960_000,
      levies: {
        rateBp: 2700,
        contributionsCents: 1_740_000,
        taxCents: 139_200,
        netCents: 5_080_800,
        monthlyNetCents: 423_400,
      },
      ceiling: { share: 6_960_000 / 8_360_000, tone: "success" },
    })
  })

  it("rounds the billed days to the half day", () => {
    const figures = scenarioFigures(scenarioLine({ daysPerWeek: 2.5 }), RATES, TODAY)

    expect(figures.days).toBe(96.5)
  })

  it("goes above the ceiling at five days a week", () => {
    const figures = scenarioFigures(scenarioLine({ daysPerWeek: 5 }), RATES, TODAY)

    expect(figures.ceiling).toMatchObject({ tone: "destructive" })
  })

  it("ignores a rate dated during the following year", () => {
    const later = rateWithCeiling({
      validFrom: isoDayToDate("2028-07-01"),
      contributionRateBp: 5000,
      taxProvisionRateBp: 1000,
    })

    const figures = scenarioFigures(scenarioLine(), [...RATES, later], TODAY)

    expect(figures.levies).toMatchObject({ contributionsCents: 1_740_000, taxCents: 139_200 })
  })

  it("adds the two rates as they are stored, whatever the rounded amounts say", () => {
    const rate = rateWithCeiling({ contributionRateBp: 2460, taxProvisionRateBp: 225 })

    const figures = scenarioFigures(scenarioLine({ dailyRate: 137 }), [rate], TODAY)

    expect(figures.levies?.rateBp).toBe(2685)
  })

  it("leaves the levies empty without a rate in force", () => {
    const figures = scenarioFigures(scenarioLine(), [], TODAY)

    expect(figures).toMatchObject({
      revenueCents: 6_960_000,
      levies: null,
      ceiling: null,
    })
  })

  it("reads scenarios for the year after next once the year turns", () => {
    const newYear = isoDayToDate("2028-01-01")

    const figures = scenarioFigures(scenarioLine(), RATES, newYear)

    expect(figures.year).toBe(2029)
  })
})
