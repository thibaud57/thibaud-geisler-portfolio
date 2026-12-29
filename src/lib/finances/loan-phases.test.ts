import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { suspendedThenResumed } from "@/testing/finances"
import { refused } from "@/testing/matchers"

import { planPhaseWrite } from "./loan-phases"

const [before, suspension, resumed] = suspendedThenResumed

const until = (isoDay: string) => ({ ...suspension, endsOn: isoDayToDate(isoDay) })

const resumedUntilDecember = { ...resumed, endsOn: isoDayToDate("2027-12-31") }

// Trou voulu : la reprise ne commence pas le lendemain de la suspension.
const later = { ...resumed, startsOn: isoDayToDate("2027-11-01") }

const written = (shifted: unknown) => ({ ok: true, value: { host: undefined, parts: [], shifted } })

describe("planPhaseWrite on a modified phase", () => {
  it.each([
    {
      title: "pulls the next phase back with an earlier end",
      end: "2027-06-30",
      next: "2027-07-01",
    },
    { title: "pushes the next phase with a later end", end: "2027-11-30", next: "2027-12-01" },
  ])("$title", ({ end, next }) => {
    const plan = planPhaseWrite([before, resumed], until(end), suspension)

    expect(plan).toEqual(written({ ...resumed, startsOn: isoDayToDate(next) }))
  })

  it("leaves the next phase its last day", () => {
    const plan = planPhaseWrite([before, resumedUntilDecember], until("2027-12-30"), suspension)

    expect(plan).toEqual(written({ ...resumedUntilDecember, startsOn: isoDayToDate("2027-12-31") }))
  })

  it.each(["2027-12-31", "2028-01-31"])(
    "refuses an end that leaves the next phase no day (%s)",
    (end) => {
      const plan = planPhaseWrite([before, resumedUntilDecember], until(end), suspension)

      expect(plan).toEqual(refused("phase_overlap"))
    },
  )

  it("refuses as an overlap an end that eats the next phase ahead of an open one", () => {
    const open = { ...resumed, startsOn: isoDayToDate("2028-01-01") }

    const plan = planPhaseWrite(
      [before, resumedUntilDecember, open],
      until("2028-03-31"),
      suspension,
    )

    expect(plan).toEqual(refused("phase_overlap"))
  })

  it("refuses an emptied end while a phase follows", () => {
    const plan = planPhaseWrite([before, resumed], { ...suspension, endsOn: null }, suspension)

    expect(plan).toEqual(refused("open_phase_not_last"))
  })

  it.each([
    {
      title: "leaves a phase that does not follow on where it is",
      end: "2027-10-15",
      expected: written(undefined),
    },
    {
      title: "refuses an end that runs over a phase that does not follow on",
      end: "2027-11-15",
      expected: refused("phase_overlap"),
    },
  ])("$title", ({ end, expected }) => {
    const plan = planPhaseWrite([before, later], until(end), suspension)

    expect(plan).toEqual(expected)
  })

  it("refuses to pull the next phase over an earlier one", () => {
    const moved = { startsOn: isoDayToDate("2027-01-01"), endsOn: isoDayToDate("2027-02-28") }

    const plan = planPhaseWrite([before, resumed], moved, suspension)

    expect(plan).toEqual(refused("phase_overlap"))
  })
})
