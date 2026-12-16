import { describe, expect, it } from "vitest"

import { activityReportInputSchema } from "./activity-report"

const validInput = {
  month: "2027-01",
  phaseId: "phase-1",
  workedDays: "19.5",
  sentAt: "",
  content: "",
}

describe("activityReportInputSchema", () => {
  it("normalizes a month input to its first day in UTC", () => {
    const result = activityReportInputSchema.parse({ ...validInput, month: "2027-01" })

    expect(result.month).toEqual(new Date("2027-01-01T00:00:00Z"))
  })

  it("rejects a non half-day worked days input", () => {
    const rejected = activityReportInputSchema.safeParse({ ...validInput, workedDays: "19.3" })
    const accepted = activityReportInputSchema.safeParse({ ...validInput, workedDays: "19.5" })

    expect(rejected.success).toBe(false)
    expect(accepted.success).toBe(true)
  })

  it("rejects more worked days than a month holds", () => {
    const rejected = activityReportInputSchema.safeParse({ ...validInput, workedDays: "31.5" })
    const accepted = activityReportInputSchema.safeParse({ ...validInput, workedDays: "31" })

    expect(rejected.error?.issues.map((issue) => issue.path)).toEqual([["workedDays"]])
    expect(accepted.success).toBe(true)
  })
})
