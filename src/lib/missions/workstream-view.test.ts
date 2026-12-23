import { describe, expect, it } from "vitest"

import type { WorkstreamPriority, WorkstreamStatus } from "@/generated/prisma/client"
import {
  WORKSTREAM_BOARD_ORDER,
  boardColumns,
  openTasksMessage,
  taskProgressLabel,
} from "@/lib/missions/workstream-view"

function row(status: WorkstreamStatus, priority: WorkstreamPriority, takenOn: string) {
  return { status, priority, takenOn: new Date(takenOn) }
}

describe("boardColumns", () => {
  it("lays out the five board columns in mockup order, empty ones included", () => {
    const columns = boardColumns([])

    expect(columns).toEqual(WORKSTREAM_BOARD_ORDER.map((status) => ({ status, items: [] })))
    expect(columns.map((column) => column.status)).toEqual([
      "BACKLOG",
      "EN_COURS",
      "FAIT",
      "EN_PAUSE",
      "ABANDONNE",
    ])
  })

  it("sorts the cards of a column by priority then taking date", () => {
    const medium = row("EN_COURS", "MOYENNE", "2027-01-02")
    const high = row("EN_COURS", "HAUTE", "2027-01-10")

    const columns = boardColumns([medium, high])

    expect(columns.find((column) => column.status === "EN_COURS")?.items).toEqual([high, medium])
  })
})

describe("task progress wording", () => {
  it("words done tasks over the total", () => {
    expect(taskProgressLabel({ done: 2, total: 5 })).toBe("2 sur 5")
  })
})

describe("openTasksMessage", () => {
  it("words the open tasks left after a move to done", () => {
    expect(openTasksMessage("FAIT", { done: 2, total: 2 })).toBeUndefined()
    expect(openTasksMessage("FAIT", { done: 1, total: 2 })).toBe("1 tâche reste ouverte")
    expect(openTasksMessage("FAIT", { done: 1, total: 3 })).toBe("2 tâches restent ouvertes")
  })

  it("stays silent for a move to any other status", () => {
    expect(openTasksMessage("EN_COURS", { done: 0, total: 3 })).toBeUndefined()
  })
})
