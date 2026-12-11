import { describe, expect, it } from "vitest"

import { missionPhaseInputSchema, phaseFormSchema } from "./mission-phase"

const formPhase = {
  label: "Trimestre 1",
  contractorId: "company-1",
  startDate: "2027-01-01",
  endDate: "2027-03-31",
  dailyRate: "550",
  soldDays: "60",
}

const validPhase = { ...formPhase, documentId: "" }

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

describe("phaseFormSchema", () => {
  const documentFields = { kind: "BON_DE_COMMANDE", reference: "BC-0002", signedAt: "" }

  it("rejects a new document without kind", () => {
    const result = phaseFormSchema.safeParse({
      phase: formPhase,
      document: { mode: "new", fields: { ...documentFields, kind: "" } },
    })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([
      ["document", "fields", "kind"],
    ])
  })

  it("rejects an existing document without version", () => {
    const result = phaseFormSchema.safeParse({
      phase: formPhase,
      document: { mode: "existing", id: "document-1", version: "", fields: documentFields },
    })

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["document", "version"]])
  })

  it("accepts a phase without document", () => {
    const result = phaseFormSchema.safeParse({ phase: formPhase, document: { mode: "none" } })

    expect(result.success).toBe(true)
  })
})
