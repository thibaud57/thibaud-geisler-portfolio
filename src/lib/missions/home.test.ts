import { describe, expect, it } from "vitest"

import { isoDayToDate, zonedDayStart } from "@/lib/date-time"
import { companyIdSchema, missionPhaseIdSchema, opportunityIdSchema } from "@/lib/ids"

import {
  lastWorkingDayOfMonth,
  missionAgendaEvents,
  monthReportState,
  progressPercent,
  type HomeMission,
  type HomeReport,
} from "./home"

const day = isoDayToDate

function report(month: string, sentAt: string | null, missing = 0): HomeReport {
  return { month: day(month), sentAt: sentAt === null ? null : day(sentAt), missing }
}

function phase(label: string, startDate: string, endDate: string) {
  return {
    id: missionPhaseIdSchema.parse(`phase-${label}`),
    label,
    startDate: day(startDate),
    endDate: day(endDate),
    soldDays: 60,
    consumedDays: 0,
  }
}

function mission(name: string, overrides: Partial<HomeMission> = {}): HomeMission {
  return {
    opportunityId: opportunityIdSchema.parse(`opp-${name}`),
    title: `Mission ${name}`,
    role: "Développeur",
    daysPerWeek: 4,
    workMode: null,
    ongoing: true,
    company: { id: companyIdSchema.parse(`co-${name}`), name, logoFilename: null },
    via: null,
    phases: [phase("BDC T1", "2027-01-04", "2027-04-30")],
    inProgressWorkstreams: 0,
    openPoints: 0,
    reports: [],
    ...overrides,
  }
}

const titlesOn = (events: readonly { start: Date; title: string }[], isoDay: string) =>
  events
    .filter((event) => event.start.getTime() === zonedDayStart(day(isoDay)).getTime())
    .map((event) => event.title)

describe("monthReportState", () => {
  it("tells the state of the month report", () => {
    const acme = mission("Acme", {
      reports: [report("2027-03-01", null, 1), report("2027-04-01", "2027-04-02")],
    })

    const states = ["2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01"].map((month) =>
      monthReportState(acme, day(month)),
    )

    expect(states).toEqual([
      { kind: "to_create" },
      { kind: "draft", missing: 1 },
      { kind: "sent", sentAt: day("2027-04-02") },
      null,
    ])
  })
})

describe("progressPercent", () => {
  it("caps the progress at 100", () => {
    const values = [progressPercent(39.5, 60), progressPercent(62, 60)]

    expect(values).toEqual([66, 100])
  })
})

describe("lastWorkingDayOfMonth", () => {
  it("finds the last working day of a month", () => {
    const days = [day("2027-03-01"), day("2027-07-01")].map(lastWorkingDayOfMonth)

    expect(days).toEqual([day("2027-03-31"), day("2027-07-30")])
  })
})

describe("missionAgendaEvents", () => {
  it("places sent reports, reports to send and phase ends", () => {
    const acme = mission("Acme", {
      phases: [phase("BDC T1", "2027-01-04", "2027-03-31")],
      reports: [report("2027-01-01", "2027-02-01"), report("2027-02-01", "2027-03-03")],
    })

    const events = missionAgendaEvents([acme])

    expect(titlesOn(events, "2027-03-03")).toEqual(["CRA février · Acme"])
    expect(titlesOn(events, "2027-03-31")).toEqual([
      "CRA mars à envoyer · Acme",
      "Fin BDC T1 · Acme",
    ])
    expect(events.filter((event) => event.title.includes("à envoyer"))).toHaveLength(1)
    expect(events.find((event) => event.title === "CRA mars à envoyer · Acme")).toMatchObject({
      color: "var(--color-warning)",
      end: zonedDayStart(day("2027-03-31"), 1),
      data: { href: "/admin/missions/co-Acme/cra?mission=opp-Acme" },
    })
    expect(events.find((event) => event.title === "Fin BDC T1 · Acme")).toMatchObject({
      color: "var(--color-muted-foreground)",
      data: { href: "/admin/missions/co-Acme?mission=opp-Acme" },
    })
  })

  it("keeps the history of a finished mission without reports to send", () => {
    const finished = mission("Acme", {
      ongoing: false,
      phases: [phase("BDC T1", "2027-01-04", "2027-03-31")],
      reports: [report("2027-01-01", "2027-02-01")],
    })

    const events = missionAgendaEvents([finished])

    expect(events.map((event) => event.title)).toEqual(["CRA janvier · Acme", "Fin BDC T1 · Acme"])
  })

  it("alternates mission colors", () => {
    const missions = [
      mission("Acme", { reports: [report("2027-01-01", "2027-02-01")] }),
      mission("Globex", { reports: [report("2027-01-01", "2027-02-02")] }),
    ]

    const events = missionAgendaEvents(missions)

    expect(events.filter((event) => event.title.startsWith("CRA janvier ·"))).toMatchObject([
      { title: "CRA janvier · Acme", color: "var(--color-primary)" },
      { title: "CRA janvier · Globex", color: "var(--color-info)" },
    ])
  })

  it("skips a month without covering phase", () => {
    const acme = mission("Acme", {
      phases: [
        phase("BDC 1", "2027-01-04", "2027-01-29"),
        phase("BDC 2", "2027-03-01", "2027-03-31"),
      ],
    })

    const events = missionAgendaEvents([acme])

    expect(
      events.filter((event) => event.title.includes("à envoyer")).map((event) => event.title),
    ).toEqual(["CRA janvier à envoyer · Acme", "CRA mars à envoyer · Acme"])
  })
})
