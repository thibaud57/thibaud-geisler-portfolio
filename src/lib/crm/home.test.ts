import { describe, expect, it } from "vitest"

import { dueLabel, interviewEvents, overdueDays } from "./home"

describe("overdueDays", () => {
  it.each([
    ["2026-12-02T07:00:00Z", 0],
    ["2026-12-02T22:30:00Z", 0],
    ["2026-12-01T23:30:00Z", 0],
    ["2026-12-01T22:30:00Z", 1],
    ["2026-11-25T09:00:00Z", 7],
  ])("counts %s as %i day(s) late on 2 December in Paris", (occurredAt, expected) => {
    const days = overdueDays(new Date(occurredAt), new Date("2026-12-02T10:00:00Z"))

    expect(days).toBe(expected)
  })
})

describe("dueLabel", () => {
  it.each([
    [0, "Aujourd'hui"],
    [1, "En retard de 1 j"],
    [12, "En retard de 12 j"],
  ])("labels %i day(s) late as %s", (days, expected) => {
    const label = dueLabel(days)

    expect(label).toBe(expected)
  })
})

describe("interviewEvents", () => {
  const base = { opportunity: { title: "Plateforme Acme" } }

  it("keeps only planned interviews, timed from their schedule", () => {
    const interviews = [
      {
        ...base,
        id: "i-1",
        status: "PLANIFIE" as const,
        scheduledAt: new Date("2026-12-03T09:00:00Z"),
      },
      {
        ...base,
        id: "i-2",
        status: "FAIT" as const,
        scheduledAt: new Date("2026-12-01T09:00:00Z"),
      },
      {
        ...base,
        id: "i-3",
        status: "ANNULE" as const,
        scheduledAt: new Date("2026-12-04T09:00:00Z"),
      },
    ]

    const events = interviewEvents(interviews)

    expect(events.map((event) => event.id)).toEqual(["i-1"])
    expect(events[0]).toMatchObject({
      title: "Entretien · Plateforme Acme",
      start: new Date("2026-12-03T09:00:00Z"),
      end: new Date("2026-12-03T10:00:00Z"),
      allDay: false,
      draggable: false,
    })
  })
})
