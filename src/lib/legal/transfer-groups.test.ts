import { describe, expect, it } from "vitest"

import { groupByFramework } from "./transfer-groups"

describe("groupByFramework", () => {
  it("keeps one group per safeguard when countries rely on different ones", () => {
    const transfers = [
      { country: "US", framework: "DATA_PRIVACY_FRAMEWORK" },
      { country: "SG", framework: "STANDARD_CONTRACTUAL_CLAUSES" },
    ] as const

    const groups = groupByFramework(transfers)

    expect(groups).toEqual([
      { framework: "DATA_PRIVACY_FRAMEWORK", countries: ["US"] },
      { framework: "STANDARD_CONTRACTUAL_CLAUSES", countries: ["SG"] },
    ])
  })

  it("gathers the countries that share a safeguard", () => {
    const transfers = [
      { country: "VG", framework: "STANDARD_CONTRACTUAL_CLAUSES" },
      { country: "AE", framework: "STANDARD_CONTRACTUAL_CLAUSES" },
    ] as const

    const groups = groupByFramework(transfers)

    expect(groups).toEqual([{ framework: "STANDARD_CONTRACTUAL_CLAUSES", countries: ["VG", "AE"] }])
  })
})
