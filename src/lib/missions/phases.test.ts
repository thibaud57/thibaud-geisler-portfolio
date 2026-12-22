import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"

import {
  billedAmount,
  consumedDays,
  coversMonth,
  periodsOverlap,
  phaseAmount,
  phasesSpan,
  phaseStatus,
  proposedPhaseForMonth,
  type PhasePeriod,
  type PhaseStatus,
} from "./phases"

const TODAY = isoDayToDate("2026-11-18")

function period(startDate: string, endDate: string): PhasePeriod {
  return { startDate: isoDayToDate(startDate), endDate: isoDayToDate(endDate) }
}

const SIGNED = { signedAt: new Date("2026-01-05T10:00:00Z") }

describe("phaseAmount", () => {
  it("computes the amount from daily rate and sold days", () => {
    expect(phaseAmount({ dailyRate: 600, soldDays: 60 })).toBe(36000)
    expect(phaseAmount({ dailyRate: 600, soldDays: 0.5 })).toBe(300)
  })
})

describe("consumedDays", () => {
  it("sums worked days of the given reports", () => {
    expect(consumedDays([{ workedDays: 19.5 }, { workedDays: 20 }])).toBe(39.5)
  })
})

describe("phaseStatus", () => {
  it.each([{ document: null }, { document: { signedAt: null } }])(
    "reports an unsigned phase as to sign even when ended",
    ({ document }) => {
      expect(phaseStatus({ ...period("2026-01-01", "2026-03-31"), document }, TODAY)).toBe(
        "A_SIGNER",
      )
    },
  )

  it.each<{ start: string; end: string; expected: PhaseStatus }>([
    { start: "2026-11-19", end: "2026-12-31", expected: "A_VENIR" },
    { start: "2026-11-18", end: "2026-12-31", expected: "EN_COURS" },
    { start: "2026-10-01", end: "2026-11-18", expected: "EN_COURS" },
    { start: "2026-10-01", end: "2026-11-17", expected: "TERMINEE" },
  ])("dates a signed phase $start to $end as $expected", ({ start, end, expected }) => {
    expect(phaseStatus({ ...period(start, end), document: SIGNED }, TODAY)).toBe(expected)
  })
})

describe("periodsOverlap", () => {
  it("detects overlapping periods including shared bounds", () => {
    const base = period("2026-01-01", "2026-03-31")

    expect(periodsOverlap(base, period("2026-03-31", "2026-06-30"))).toBe(true)
    expect(periodsOverlap(base, period("2026-02-01", "2026-02-15"))).toBe(true)
    expect(periodsOverlap(base, period("2026-04-01", "2026-06-30"))).toBe(false)
    expect(periodsOverlap(period("2026-04-01", "2026-06-30"), base)).toBe(false)
  })
})

describe("coversMonth", () => {
  it("tells whether a period covers at least one day of a month", () => {
    const phase = period("2026-02-15", "2026-04-10")

    expect(coversMonth(phase, isoDayToDate("2026-01-01"))).toBe(false)
    expect(coversMonth(phase, isoDayToDate("2026-02-01"))).toBe(true)
    expect(coversMonth(phase, isoDayToDate("2026-03-01"))).toBe(true)
    expect(coversMonth(phase, isoDayToDate("2026-04-01"))).toBe(true)
    expect(coversMonth(phase, isoDayToDate("2026-05-01"))).toBe(false)
    expect(coversMonth(period("2026-01-31", "2026-01-31"), isoDayToDate("2026-01-01"))).toBe(true)
  })
})

describe("proposedPhaseForMonth", () => {
  const first = { ...period("2026-01-01", "2026-03-15"), id: "first" }
  const second = { ...period("2026-03-16", "2026-06-30"), id: "second" }

  it("proposes the phase covering the first day of the month", () => {
    expect(proposedPhaseForMonth([first, second], isoDayToDate("2026-03-01"))).toBe(first)
    expect(proposedPhaseForMonth([first, second], isoDayToDate("2026-04-01"))).toBe(second)
  })

  it("falls back to the first phase covering the month", () => {
    const late = { ...period("2026-05-10", "2026-05-31"), id: "late" }
    const later = { ...period("2026-05-20", "2026-06-30"), id: "later" }

    expect(proposedPhaseForMonth([late, later], isoDayToDate("2026-05-01"))).toBe(late)
  })

  it("proposes nothing when no phase covers the month", () => {
    expect(proposedPhaseForMonth([first, second], isoDayToDate("2026-09-01"))).toBeNull()
  })
})

describe("phasesSpan", () => {
  it("spans from the first start to the last end", () => {
    expect(
      phasesSpan([period("2026-04-01", "2026-06-30"), period("2026-01-01", "2026-03-31")]),
    ).toEqual(period("2026-01-01", "2026-06-30"))
  })

  it("has no span without phase", () => {
    expect(phasesSpan([])).toBeNull()
  })
})

describe("billedAmount", () => {
  const SENT = isoDayToDate("2026-02-02")
  const PHASES = [
    { id: "phase-1", dailyRate: 600 },
    { id: "phase-2", dailyRate: 650 },
  ]

  it("adds the days of the sent reports at the daily rate of their phase, drafts left out", () => {
    const billed = billedAmount(PHASES, [
      { phaseId: "phase-1", workedDays: 19.5, sentAt: SENT },
      { phaseId: "phase-2", workedDays: 10, sentAt: SENT },
      { phaseId: "phase-2", workedDays: 5, sentAt: null },
    ])

    expect(billed).toBe(18200)
  })

  it("shows nothing as long as no report is sent", () => {
    const billed = billedAmount(PHASES, [{ phaseId: "phase-1", workedDays: 5, sentAt: null }])

    expect(billed).toBeNull()
  })
})
