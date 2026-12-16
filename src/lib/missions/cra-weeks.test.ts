import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import type { PhasePeriod } from "@/lib/missions/phases"

import { craWeekLabel, craWeeksToWrite, isMondayIso, type CraWeek } from "./cra-weeks"

type Report = Parameters<typeof craWeeksToWrite>[0]["reports"][number]

function period(startDate: string, endDate: string): PhasePeriod {
  return { startDate: isoDayToDate(startDate), endDate: isoDayToDate(endDate) }
}

function report(month: string, sentOn: string | null, content: string | null): Report {
  return {
    month: isoDayToDate(month),
    sentAt: sentOn === null ? null : isoDayToDate(sentOn),
    content,
  }
}

const basePhases = () => [period("2027-01-04", "2027-03-31")]

const januarySent = () => report("2027-01-01", "2027-02-01", null)

const februaryDraft = () =>
  report(
    "2027-02-01",
    null,
    "## Semaine 5 : 01 au 05/02\n\n## Semaine 6 : 08 au 12/02\n\n## Semaine 7 : 15 au 19/02\n",
  )

const baseReports = () => [januarySent(), februaryDraft()]

function weeksToWrite(input: { phases?: PhasePeriod[]; reports?: Report[]; today?: string }) {
  return craWeeksToWrite({
    phases: input.phases ?? basePhases(),
    reports: input.reports ?? baseReports(),
    today: isoDayToDate(input.today ?? "2027-03-17"),
  })
}

const isoWeeksOf = (weeks: readonly CraWeek[]) => weeks.map((week) => week.isoWeek)

describe("craWeeksToWrite", () => {
  it("lists the current week then the missing past weeks, most recent first", () => {
    const weeks = weeksToWrite({})

    expect(isoWeeksOf(weeks)).toEqual([11, 10, 9, 8])
    expect(weeks.map((week) => week.current)).toEqual([true, false, false, false])
    expect(weeks[0]).toMatchObject({
      monday: isoDayToDate("2027-03-15"),
      friday: isoDayToDate("2027-03-19"),
    })
  })

  it("skips every week of a sent report", () => {
    const reports = [januarySent(), { ...februaryDraft(), sentAt: isoDayToDate("2027-03-01") }]

    const weeks = weeksToWrite({ reports })

    expect(isoWeeksOf(weeks)).toEqual([11, 10, 9])
  })

  it("keeps a week across two months while one of its parts lacks its heading", () => {
    const phases = [period("2027-03-01", "2027-04-30")]
    const april = report("2027-04-01", null, "## Semaine 13 : 01 au 02/04\n")
    const march = (content: string) => report("2027-03-01", null, content)
    const marchWeeks =
      "## Semaine 9 : 01 au 05/03\n## Semaine 10 : 08 au 12/03\n## Semaine 11 : 15 au 19/03\n## Semaine 12 : 22 au 26/03\n"

    const without = weeksToWrite({
      phases,
      reports: [march(marchWeeks), april],
      today: "2027-04-07",
    })
    const withHeading = weeksToWrite({
      phases,
      reports: [march(`${marchWeeks}## Semaine 13 : 29 au 31/03\n`), april],
      today: "2027-04-07",
    })

    expect(isoWeeksOf(without)).toEqual([14, 13])
    expect(isoWeeksOf(withHeading)).toEqual([14])
  })

  it("ignores work days outside every phase", () => {
    const phases = [period("2027-01-04", "2027-01-29"), period("2027-02-15", "2027-03-31")]

    const weeks = weeksToWrite({ phases, reports: [], today: "2027-02-24" })

    expect(isoWeeksOf(weeks)).toEqual([8, 7, 4, 3, 2, 1])
  })

  it("returns nothing for a mission without phase", () => {
    const weeks = weeksToWrite({ phases: [] })

    expect(weeks).toEqual([])
  })

  it("keeps the current week even when written", () => {
    const march = report("2027-03-01", null, "## Semaine 11 : 15 au 19/03\n")

    const weeks = weeksToWrite({ reports: [...baseReports(), march] })

    expect(weeks[0]).toMatchObject({ isoWeek: 11, current: true })
  })

  it("drops the current week once all its parts are sent", () => {
    const march = report("2027-03-01", "2027-03-31", null)

    const weeks = weeksToWrite({ reports: [...baseReports(), march], today: "2027-03-31" })

    expect(weeks.some((week) => week.current)).toBe(false)
  })
})

describe("craWeekLabel", () => {
  it("labels the current and the past weeks", () => {
    const labels = weeksToWrite({}).map(craWeekLabel)

    expect(labels[0]).toEqual({ label: "Cette semaine", meta: "15/03 → 19/03" })
    expect(labels[2]).toEqual({ label: "Semaine 9", meta: "01/03 → 05/03" })
  })
})

describe("isMondayIso", () => {
  it("tells whether an ISO day is a Monday", () => {
    const monday = isMondayIso("2027-03-01")
    const wednesday = isMondayIso("2027-03-03")

    expect(monday).toBe(true)
    expect(wednesday).toBe(false)
  })
})
