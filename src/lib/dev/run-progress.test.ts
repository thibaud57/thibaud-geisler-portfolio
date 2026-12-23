import {
  msToNextStep,
  nestTasks,
  progressOf,
  progressSummaryOf,
  type RunTask,
} from "./run-progress"

const runTask = (label: string, state: RunTask["state"] = "pending"): RunTask => ({
  label,
  state,
  durationMs: null,
})

const tasks: readonly RunTask[] = [
  { label: "Phase 1 : implémentation", state: "running", durationMs: null },
  { label: "Task 1 : lecture du quota", state: "done", durationMs: 840_000 },
]
const startedAt = "2026-12-23T08:00:00Z"
const now = Date.parse("2026-12-23T09:42:30Z")

describe("progressSummaryOf", () => {
  it("tells since when a run still going has been working, to the minute", () => {
    const result = progressSummaryOf(tasks, { startedAt, endedAt: null }, now)

    expect(result).toBe("1 sur 2 · depuis 1 h 42")
  })

  it("tells how long a finished run took, whatever the time is now", () => {
    const result = progressSummaryOf(tasks, { startedAt, endedAt: "2026-12-23T08:38:00Z" }, now)

    expect(result).toBe("1 sur 2 · en 38 min")
  })

  it("shows the count alone for a run that never started", () => {
    const result = progressSummaryOf(tasks, { startedAt: null, endedAt: null }, now)

    expect(result).toBe("1 sur 2")
  })
})

describe("msToNextStep", () => {
  it.each([
    [0, 1_000],
    [12_400, 600],
    [59_500, 500],
    [60_000, 60_000],
    [90_000, 30_000],
  ])("waits, %i ms into a run, %i ms for the next duration", (elapsed, expected) => {
    const result = msToNextStep(elapsed)

    expect(result).toBe(expected)
  })
})

describe("nestTasks", () => {
  it("puts every other line under the first phase once the list has phases", () => {
    const tasks = [
      runTask("Phase 1 : implémentation"),
      runTask("Phase 2 : revue"),
      runTask("Task 1"),
      runTask("Task 2"),
    ]

    const nested = nestTasks(tasks)

    expect(nested).toEqual([
      { task: tasks[0], nested: false },
      { task: tasks[2], nested: true },
      { task: tasks[3], nested: true },
      { task: tasks[1], nested: false },
    ])
  })

  it("keeps a list without phases flat", () => {
    const tasks = [runTask("Task 1"), runTask("Task 2")]

    const nested = nestTasks(tasks)

    expect(nested).toEqual(tasks.map((task) => ({ task, nested: false })))
  })
})

describe("progressOf", () => {
  it("counts phases and tasks together", () => {
    const tasks = [
      runTask("Phase 1 : implémentation", "running"),
      runTask("Phase 2 : revue"),
      runTask("Task 1", "done"),
      runTask("Task 2", "done"),
    ]

    const progress = progressOf(tasks)

    expect(progress).toEqual({ done: 2, running: 1, total: 4 })
  })
})
