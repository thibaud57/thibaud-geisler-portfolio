import { describe, expect, it } from "vitest"

import type { OpportunityStatus } from "@/generated/prisma/client"
import { isoDayToDate } from "@/lib/date-time"

import {
  isMissionOngoing,
  missionClientIdOf,
  missionHrefOf,
  missionPeriod,
  proposedContractorIdOf,
} from "./missions"
import type { PhasePeriod } from "./phases"

const TODAY = isoDayToDate("2026-11-18")

function period(startDate: string, endDate: string): PhasePeriod {
  return { startDate: isoDayToDate(startDate), endDate: isoDayToDate(endDate) }
}

describe("isMissionOngoing with phases", () => {
  const phases = [period("2026-01-01", "2026-03-31"), period("2026-12-01", "2027-02-28")]

  it.each<{ label: string; today: string; status: OpportunityStatus; expected: boolean }>([
    { label: "inside a phase", today: "2026-02-10", status: "ACCEPTEE", expected: true },
    { label: "between two phases", today: "2026-11-18", status: "ACCEPTEE", expected: true },
    { label: "after the last phase", today: "2027-03-01", status: "ACCEPTEE", expected: false },
    { label: "before the first phase", today: "2025-12-31", status: "ACCEPTEE", expected: false },
    {
      label: "of an unaccepted opportunity",
      today: "2026-02-10",
      status: "EN_PROCESS",
      expected: false,
    },
  ])("treats a mission $label as ongoing: $expected", ({ today, status, expected }) => {
    const mission = { status, startMonth: null, durationMonths: null, phases }

    expect(isMissionOngoing(mission, isoDayToDate(today))).toBe(expected)
  })
})

describe("isMissionOngoing without phase", () => {
  it.each<{
    label: string
    startMonth: string | null
    durationMonths: number | null
    expected: boolean
  }>([
    {
      label: "open-ended and started",
      startMonth: "2026-05-01",
      durationMonths: null,
      expected: true,
    },
    {
      label: "bounded and covering today",
      startMonth: "2026-09-01",
      durationMonths: 3,
      expected: true,
    },
    { label: "bounded and ended", startMonth: "2026-05-01", durationMonths: 3, expected: false },
    {
      label: "bounded and ending today",
      startMonth: "2026-08-18",
      durationMonths: 3,
      expected: false,
    },
    { label: "future", startMonth: "2027-01-01", durationMonths: 3, expected: false },
    { label: "without start", startMonth: null, durationMonths: 3, expected: false },
  ])(
    "treats a mission $label as ongoing: $expected",
    ({ startMonth, durationMonths, expected }) => {
      const mission = {
        status: "ACCEPTEE" as const,
        startMonth: startMonth === null ? null : isoDayToDate(startMonth),
        durationMonths,
        phases: [],
      }

      expect(isMissionOngoing(mission, TODAY)).toBe(expected)
    },
  )
})

describe("missionClientIdOf", () => {
  it("takes the client, then the intermediary, as the mission client", () => {
    expect(missionClientIdOf({ clientId: "client", intermediaryId: "esn" })).toBe("client")
    expect(missionClientIdOf({ clientId: null, intermediaryId: "esn" })).toBe("esn")
    expect(missionClientIdOf({ clientId: null, intermediaryId: null })).toBeNull()
  })
})

describe("missionHrefOf", () => {
  const accepted = {
    id: "opp",
    status: "ACCEPTEE",
    contract: "FREELANCE",
    clientId: "client",
    intermediaryId: "esn",
  } as const

  it("links an accepted opportunity to its mission client page with the mission selected", () => {
    const href = missionHrefOf(accepted)

    expect(href).toBe("/admin/missions/client?mission=opp")
  })

  it("falls back to the intermediary when there is no client", () => {
    const href = missionHrefOf({ ...accepted, clientId: null })

    expect(href).toBe("/admin/missions/esn?mission=opp")
  })

  it("gives no link to an opportunity that is not accepted", () => {
    const href = missionHrefOf({ ...accepted, status: "EN_PROCESS" })

    expect(href).toBeNull()
  })

  it.each(["CDI", "CDD", "STAGE", "ALTERNANCE", null] as const)(
    "gives no link to an accepted opportunity under the %s contract",
    (contract) => {
      const href = missionHrefOf({ ...accepted, contract })

      expect(href).toBeNull()
    },
  )

  it("gives no link to an accepted opportunity without client or intermediary", () => {
    const href = missionHrefOf({ ...accepted, clientId: null, intermediaryId: null })

    expect(href).toBeNull()
  })
})

describe("proposedContractorIdOf", () => {
  it("proposes the intermediary, then the client, as contractor", () => {
    expect(proposedContractorIdOf({ clientId: "client", intermediaryId: "esn" })).toBe("esn")
    expect(proposedContractorIdOf({ clientId: "client", intermediaryId: null })).toBe("client")
    expect(proposedContractorIdOf({ clientId: null, intermediaryId: null })).toBeNull()
  })
})

describe("missionPeriod", () => {
  it("spans the phases when there are some", () => {
    const phases = [period("2026-03-01", "2026-04-30"), period("2026-06-01", "2026-09-30")]

    const result = missionPeriod({
      startMonth: isoDayToDate("2026-01-01"),
      durationMonths: 2,
      phases,
    })

    expect(result).toEqual(period("2026-03-01", "2026-09-30"))
  })

  it("falls back to the start month and duration without phase", () => {
    const result = missionPeriod({
      startMonth: isoDayToDate("2026-01-01"),
      durationMonths: 3,
      phases: [],
    })

    expect(result).toEqual(period("2026-01-01", "2026-03-31"))
  })

  it("has no period without phase nor duration", () => {
    const result = missionPeriod({
      startMonth: isoDayToDate("2026-01-01"),
      durationMonths: null,
      phases: [],
    })

    expect(result).toBeNull()
  })
})
