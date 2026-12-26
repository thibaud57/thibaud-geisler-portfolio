import { describe, expect, it } from "vitest"

import { forecastAdjustmentSchema, forecastMonthSchema, forecastScenarioSchema } from "./forecast"

const adjustment = { days: "12", dailyRate: "650", notes: "" }

const scenario = {
  name: "Trois jours par semaine",
  daysPerWeek: "3",
  dailyRate: "600",
  workingDays: "218",
  leaveDays: "25",
  notes: "",
}

const refusedPaths = (result: { error?: { issues: readonly { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map(({ path }) => path)

describe("forecastAdjustmentSchema", () => {
  it("accepts half days", () => {
    const result = forecastAdjustmentSchema.parse({ ...adjustment, days: "16.5" })

    expect(result).toEqual({ days: 16.5, dailyRate: 650, notes: null })
  })

  it.each(["", "0", "580,5"])("says what a daily rate is when '%s' is typed", (dailyRate) => {
    const result = forecastAdjustmentSchema.safeParse({ ...adjustment, dailyRate })

    expect(result.error?.issues.map(({ message }) => message)).toEqual([
      "Le TJM est un montant en euros entiers, d'au moins 1 €",
    ])
  })

  it("rejects a quarter day", () => {
    const result = forecastAdjustmentSchema.safeParse({ ...adjustment, days: "16.25" })

    expect(refusedPaths(result)).toEqual([["days"]])
  })

  it("accepts a month of 31 days", () => {
    const result = forecastAdjustmentSchema.parse({ ...adjustment, days: "31" })

    expect(result.days).toBe(31)
  })

  it("rejects more than 31 days", () => {
    const result = forecastAdjustmentSchema.safeParse({ ...adjustment, days: "31.5" })

    expect(refusedPaths(result)).toEqual([["days"]])
  })
})

describe("forecastMonthSchema", () => {
  it("rejects a month that is not a date", () => {
    const result = forecastMonthSchema.safeParse("2027-13-01")

    expect(result.success).toBe(false)
  })
})

describe("forecastScenarioSchema", () => {
  it("reads a typed scenario as numbers", () => {
    const result = forecastScenarioSchema.parse(scenario)

    expect(result).toEqual({
      name: "Trois jours par semaine",
      daysPerWeek: 3,
      dailyRate: 600,
      workingDays: 218,
      leaveDays: 25,
      notes: null,
    })
  })

  it.each(["0.5", "5"])("accepts %s days per week", (daysPerWeek) => {
    const result = forecastScenarioSchema.parse({ ...scenario, daysPerWeek })

    expect(result.daysPerWeek).toBe(Number(daysPerWeek))
  })

  it.each(["0", "5.5"])("rejects %s days per week", (daysPerWeek) => {
    const result = forecastScenarioSchema.safeParse({ ...scenario, daysPerWeek })

    expect(refusedPaths(result)).toEqual([["daysPerWeek"]])
  })

  it("rejects more leave days than working days", () => {
    const result = forecastScenarioSchema.safeParse({ ...scenario, leaveDays: "219" })

    expect(refusedPaths(result)).toEqual([["leaveDays"]])
  })
})
