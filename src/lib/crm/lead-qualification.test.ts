import { describe, expect, it } from "vitest"

import {
  EMPTY_QUALIFICATION,
  formatLeadScore,
  pointsOf,
  QUALIFICATION_FIELDS,
  QUALIFICATION_MAX,
  qualificationRows,
  qualificationScore,
  resolveQualification,
  tierLabel,
  type QualificationPoints,
  type QualificationState,
} from "./lead-qualification"

const points = (overrides: Partial<QualificationPoints> = {}): QualificationPoints => ({
  ...EMPTY_QUALIFICATION,
  ...overrides,
})
const inbound = (state: Partial<QualificationState> = {}): QualificationState => ({
  origin: "INBOUND",
  points: points(),
  score: null,
  ...state,
})

describe("pointsOf", () => {
  it("keeps only the four qualification fields of a row", () => {
    const row = {
      id: "lead-1",
      score: 8,
      budgetPoints: 3,
      needPoints: 2,
      authorityPoints: null,
      fitPoints: 1,
    }

    const result = pointsOf(row)

    expect(result).toEqual(points({ budgetPoints: 3, needPoints: 2, fitPoints: 1 }))
  })
})

describe("qualificationScore", () => {
  it("sums the filled points and ignores an empty pillar", () => {
    const score = qualificationScore(points({ budgetPoints: 2, needPoints: 3 }))

    expect(score).toBe(5)
  })

  it("counts a tier of zero as a filled point", () => {
    const score = qualificationScore(points({ fitPoints: 0 }))

    expect(score).toBe(0)
  })

  it("has no score without any point", () => {
    const score = qualificationScore(points())

    expect(score).toBeNull()
  })
})

describe("resolveQualification", () => {
  it("computes the score once a point is set", () => {
    const current = inbound({ score: 7 })

    const result = resolveQualification(current, { points: { needPoints: 3 } })

    expect(result.score).toBe(3)
  })

  it("clears the score when the last point is removed", () => {
    const current = inbound({ points: points({ needPoints: 3 }), score: 3 })

    const result = resolveQualification(current, { points: { needPoints: null } })

    expect(result).toEqual({ points: points(), score: null })
  })

  it("keeps a carried-over score when no point exists before or after", () => {
    const current = inbound({ score: 7 })

    const result = resolveQualification(current, { points: points() })

    expect(result.score).toBe(7)
  })

  it("clears the points the write does not give when the origin changes", () => {
    const current = inbound({
      points: points({ budgetPoints: 3, needPoints: 2, authorityPoints: 1, fitPoints: 2 }),
      score: 8,
    })

    const result = resolveQualification(current, { origin: "OUTBOUND", points: {} })

    expect(result).toEqual({ points: points(), score: null })
  })

  it("applies the points sent with a new origin and clears the others", () => {
    const current = inbound({ points: points({ budgetPoints: 3, fitPoints: 2 }), score: 5 })

    const result = resolveQualification(current, { origin: "OUTBOUND", points: { needPoints: 2 } })

    expect(result).toEqual({ points: points({ needPoints: 2 }), score: 2 })
  })

  it("keeps the current point when the patch gives an explicit undefined", () => {
    const current = inbound({ points: points({ budgetPoints: 3 }), score: 3 })

    const result = resolveQualification(current, {
      points: { budgetPoints: undefined, fitPoints: 1 },
    })

    expect(result).toEqual({ points: points({ budgetPoints: 3, fitPoints: 1 }), score: 4 })
  })

  it("keeps the points when the origin is sent unchanged", () => {
    const current = inbound({ points: points({ budgetPoints: 3 }), score: 3 })

    const result = resolveQualification(current, { origin: "INBOUND", points: { fitPoints: 1 } })

    expect(result).toEqual({ points: points({ budgetPoints: 3, fitPoints: 1 }), score: 4 })
  })
})

describe("grid labels", () => {
  it("names a tier by the origin of the lead", () => {
    const inboundLabel = tierLabel("INBOUND", "needPoints", 3)
    const outboundLabel = tierLabel("OUTBOUND", "needPoints", 1)

    expect(inboundLabel).toBe("Brief complet · 3 pts")
    expect(outboundLabel).toBe("Post ou présence en conf · 1 pt")
  })

  it("names the zero tier of a pillar", () => {
    const label = tierLabel("OUTBOUND", "authorityPoints", 0)

    expect(label).toBe("Décideur enfoui · 0 pt")
  })

  it("rejects a tier beyond the pillar maximum", () => {
    const act = () => tierLabel("INBOUND", "fitPoints", 3)

    expect(act).toThrow(RangeError)
  })

  it("lists one row per pillar of the origin, empty for an unset pillar", () => {
    const rows = qualificationRows("OUTBOUND", points({ budgetPoints: 3 }))

    expect(rows).toEqual([
      { label: "Capacité à payer", value: "Grand compte ou boîte établie · 3 pts" },
      { label: "Force du signal", value: null },
      { label: "Accessibilité du décideur", value: null },
      { label: "Angle différenciant", value: null },
    ])
  })

  describe.each(["INBOUND", "OUTBOUND"] as const)("the %s grid", (origin) => {
    it.each(QUALIFICATION_FIELDS)("labels every point of %s and no more", (field) => {
      const labelOfMax = () => tierLabel(origin, field, QUALIFICATION_MAX[field])
      const labelPastMax = () => tierLabel(origin, field, QUALIFICATION_MAX[field] + 1)

      expect(labelOfMax).not.toThrow()
      expect(labelPastMax).toThrow(RangeError)
    })
  })

  it("formats a score out of ten", () => {
    const formatted = formatLeadScore(8)
    const empty = formatLeadScore(null)

    expect(formatted).toBe("8 / 10")
    expect(empty).toBeNull()
  })
})
