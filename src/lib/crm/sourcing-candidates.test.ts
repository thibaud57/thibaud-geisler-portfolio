import { candidateFreshness, candidateRetentionCutoff } from "@/lib/crm/sourcing-candidates"

describe("candidateRetentionCutoff", () => {
  it("falls eighteen months before the day of the read", () => {
    const cutoff = candidateRetentionCutoff(new Date("2026-11-27T10:00:00Z"))

    expect(cutoff).toEqual(new Date("2025-05-27T00:00:00Z"))
  })
})

describe("candidateFreshness", () => {
  const offer = { signalType: "OFFRE_POSTE", occurredOn: new Date("2026-10-27") } as const

  it("ages with the date of the read, without any write", () => {
    const freshnessAtDay = candidateFreshness(offer, new Date("2026-11-27T10:00:00Z"))
    const freshnessThreeMonthsLater = candidateFreshness(offer, new Date("2027-02-27T10:00:00Z"))

    expect(freshnessAtDay).toBe("RECENT")
    expect(freshnessThreeMonthsLater).toBe("A_CONFIRMER")
  })

  it("has no freshness for a type without a rule", () => {
    const freshness = candidateFreshness(
      { ...offer, signalType: "PIVOT" },
      new Date("2026-11-27T10:00:00Z"),
    )

    expect(freshness).toBeNull()
  })
})
