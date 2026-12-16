import { describe, expect, it } from "vitest"

import type { DeliverableStatus } from "@/generated/prisma/client"

import {
  compareWorkstreams,
  deliverablesAdvancedInPeriod,
  groupItems,
  nextDeliverableStatus,
  notesInPeriod,
  openPointsInPeriod,
  taskProgress,
} from "./workstreams"

const day = (isoDay: string) => new Date(`${isoDay}T00:00:00.000Z`)

describe("compareWorkstreams", () => {
  it("sorts high priority before medium, then the oldest taken date first", () => {
    const medium = { priority: "MOYENNE", takenOn: day("2027-01-04") } as const
    const highLate = { priority: "HAUTE", takenOn: day("2027-01-20") } as const
    const highEarly = { priority: "HAUTE", takenOn: day("2027-01-05") } as const

    const sorted = [medium, highLate, highEarly].toSorted(compareWorkstreams)

    expect(sorted).toEqual([highEarly, highLate, medium])
  })
})

describe("taskProgress", () => {
  it("counts the ticked tasks over the total", () => {
    const tasks = [{ doneOn: day("2027-01-05") }, { doneOn: null }]

    expect(taskProgress(tasks)).toEqual({ done: 1, total: 2 })
  })
})

describe("nextDeliverableStatus", () => {
  it.each<[DeliverableStatus, DeliverableStatus]>([
    ["PREVU", "EN_COURS"],
    ["EN_COURS", "FAIT"],
    ["FAIT", "FAIT"],
    ["EN_PAUSE", "EN_COURS"],
  ])("moves %s to %s", (status, expected) => {
    expect(nextDeliverableStatus(status)).toBe(expected)
  })
})

const week = { startDate: day("2027-01-11"), endDate: day("2027-01-15") }

describe("notesInPeriod", () => {
  it("keeps only the notes dated inside the period", () => {
    const notes = [
      { date: day("2027-01-05") },
      { date: day("2027-01-12") },
      { date: day("2027-01-19") },
    ]

    expect(notesInPeriod(notes, week)).toEqual([{ date: day("2027-01-12") }])
  })
})

describe("openPointsInPeriod", () => {
  it("keeps the points open at some moment of the period, bounds included", () => {
    const resolvedOnFirstDay = { openedOn: day("2027-01-04"), resolvedOn: day("2027-01-11") }
    const openedOnLastDay = { openedOn: day("2027-01-15"), resolvedOn: null }
    const stillOpen = { openedOn: day("2027-01-04"), resolvedOn: null }
    const openedAndResolvedInside = { openedOn: day("2027-01-12"), resolvedOn: day("2027-01-13") }
    const resolvedBefore = { openedOn: day("2027-01-04"), resolvedOn: day("2027-01-08") }
    const openedAfter = { openedOn: day("2027-01-18"), resolvedOn: null }

    const open = openPointsInPeriod(
      [
        resolvedOnFirstDay,
        openedOnLastDay,
        stillOpen,
        openedAndResolvedInside,
        resolvedBefore,
        openedAfter,
      ],
      week,
    )

    expect(open).toEqual([resolvedOnFirstDay, openedOnLastDay, stillOpen, openedAndResolvedInside])
  })
})

describe("deliverablesAdvancedInPeriod", () => {
  it("keeps the deliverables moved to in progress or done inside the period", () => {
    const doneInside = { status: "FAIT", statusChangedOn: day("2027-01-12") } as const
    const pausedInside = { status: "EN_PAUSE", statusChangedOn: day("2027-01-12") } as const
    const doneBefore = { status: "FAIT", statusChangedOn: day("2027-01-05") } as const
    const startedInside = { status: "EN_COURS", statusChangedOn: day("2027-01-13") } as const

    const advanced = deliverablesAdvancedInPeriod(
      [doneInside, pausedInside, doneBefore, startedInside],
      week,
    )

    expect(advanced).toEqual([doneInside, startedInside])
  })
})

describe("groupItems", () => {
  it("puts ungrouped items first, then groups in order of first appearance", () => {
    const items = [
      { id: 1, group: "Lot 1" },
      { id: 2, group: "Lot 2" },
      { id: 3, group: null },
      { id: 4, group: "Lot 1" },
    ]

    expect(groupItems(items)).toEqual([
      { group: null, items: [{ id: 3, group: null }] },
      {
        group: "Lot 1",
        items: [
          { id: 1, group: "Lot 1" },
          { id: 4, group: "Lot 1" },
        ],
      },
      { group: "Lot 2", items: [{ id: 2, group: "Lot 2" }] },
    ])
  })
})
