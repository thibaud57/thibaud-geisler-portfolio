import { describe, expect, it } from "vitest"

import { companyVersion, leadVersion, recordVersion } from "./record-version"

const EARLY = new Date("2026-01-01T10:00:00.000Z")
const MIDDLE = new Date("2026-01-02T10:00:00.000Z")
const LATE = new Date("2026-01-03T10:00:00.123Z")

describe("recordVersion", () => {
  it("returns the most recent timestamp as an ISO instant, ignoring absent ones", () => {
    const version = recordVersion([MIDDLE, null, LATE, undefined, EARLY])

    expect(version).toBe("2026-01-03T10:00:00.123Z")
  })
})

describe("companyVersion", () => {
  it.each([
    ["the company", { updatedAt: LATE, legalEntity: { updatedAt: EARLY, address: null } }],
    [
      "the legal entity",
      { updatedAt: EARLY, legalEntity: { updatedAt: LATE, address: { updatedAt: MIDDLE } } },
    ],
    [
      "the headquarters",
      { updatedAt: EARLY, legalEntity: { updatedAt: MIDDLE, address: { updatedAt: LATE } } },
    ],
  ])("moves with %s", (_part, company) => {
    const version = companyVersion(company)

    expect(version).toBe(LATE.toISOString())
  })

  it("is the company timestamp when it has no legal entity", () => {
    const version = companyVersion({ updatedAt: MIDDLE, legalEntity: null })

    expect(version).toBe(MIDDLE.toISOString())
  })
})

describe("leadVersion", () => {
  it.each([
    ["the person", { personUpdatedAt: LATE, leadUpdatedAt: EARLY }],
    ["the lead", { personUpdatedAt: EARLY, leadUpdatedAt: LATE }],
  ])("moves with %s", (_part, lead) => {
    const version = leadVersion(lead)

    expect(version).toBe(LATE.toISOString())
  })
})
