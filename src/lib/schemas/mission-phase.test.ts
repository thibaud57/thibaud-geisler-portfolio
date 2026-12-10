import { describe, expect, it } from "vitest"

import { missionPhaseInputSchema } from "./mission-phase"

const validPhase = {
  label: "Trimestre 1",
  contractorId: "company-1",
  startDate: "2027-01-01",
  endDate: "2027-03-31",
  dailyRate: "550",
  soldDays: "60",
  documentId: "",
}

describe("missionPhaseInputSchema", () => {
  it("rejects an end date before the start date", () => {
    const result = missionPhaseInputSchema.safeParse({ ...validPhase, endDate: "2026-12-31" })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["endDate"]])
  })

  it("rejects a non integer daily rate", () => {
    const rejected = missionPhaseInputSchema.safeParse({ ...validPhase, dailyRate: "550.5" })
    const accepted = missionPhaseInputSchema.safeParse({ ...validPhase, dailyRate: "550" })

    expect(rejected.success).toBe(false)
    expect(accepted.success).toBe(true)
  })

  it("rejects a daily rate above the Postgres integer maximum", () => {
    const rejected = missionPhaseInputSchema.safeParse({ ...validPhase, dailyRate: "2147483648" })
    const accepted = missionPhaseInputSchema.safeParse({ ...validPhase, dailyRate: "2147483647" })

    expect(rejected.success).toBe(false)
    expect(accepted.success).toBe(true)
  })

  it("accepts half sold days", () => {
    const result = missionPhaseInputSchema.safeParse({ ...validPhase, soldDays: "12.5" })

    expect(result.data?.soldDays).toBe(12.5)
  })

  it("clears an empty document to null", () => {
    const result = missionPhaseInputSchema.parse({ ...validPhase, documentId: "" })

    expect(result.documentId).toBeNull()
  })
})
