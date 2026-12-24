import { status, task, todo } from "@/testing/thread-entries"

import {
  currentTaskOf,
  msToNextStep,
  nestTasks,
  progressOf,
  progressSummaryOf,
  runDurationOf,
  runTimesOf,
  sessionProgressOf,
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
const AT_10_00 = "2026-11-30T10:00:00.000Z"
const AT_10_14 = "2026-11-30T10:14:00.000Z"
const AT_11_42 = "2026-11-30T11:42:00.000Z"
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

describe("runDurationOf", () => {
  it.each([
    ["a run still going", { startedAt, endedAt: null }, "depuis 1 h 42"],
    ["a finished run", { startedAt, endedAt: "2026-12-23T08:38:00Z" }, "en 38 min"],
    ["a run that never started", { startedAt: null, endedAt: null }, null],
  ])("tells the duration of %s alone", (_label, times, expected) => {
    const result = runDurationOf(times, now)

    expect(result).toBe(expected)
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

describe("runTimesOf", () => {
  it("reads the times of the last run of a chain", () => {
    const entries = [
      status("run-1", "running", null, AT_10_00),
      status("run-1", "done", null, AT_10_14),
      status("run-2", "running", null, AT_11_42),
      todo("run-2", task("Task 2", "in_progress")),
    ]

    const times = runTimesOf(entries)

    expect(times).toEqual({ startedAt: AT_11_42, endedAt: null })
  })

  it.each([
    ["is still running", [], null],
    ["is done", [status("run-1", "done", null, AT_11_42)], AT_11_42],
    ["has failed", [status("run-1", "failed", null, AT_11_42)], AT_11_42],
    ["was stopped", [status("run-1", "interrupted", null, AT_11_42)], AT_11_42],
    [
      "starts over after a failure",
      [status("run-1", "failed", null, AT_10_14), status("run-1", "running", null, AT_11_42)],
      null,
    ],
  ])("tells when the run first ran and when it ended if it %s", (_label, later, endedAt) => {
    const entries = [
      status("run-1", "queued"),
      status("run-1", "running", null, AT_10_00),
      ...later,
    ]

    const times = runTimesOf(entries)

    expect(times).toEqual({ startedAt: AT_10_00, endedAt })
  })
})

describe("currentTaskOf", () => {
  const phase = (state: RunTask["state"]) => runTask("Phase 1 : implémentation", state)

  it.each([
    ["the task at work", [runTask("Task 0", "done"), runTask("Task 1", "running")]],
    ["the task rather than its phase", [phase("running"), runTask("Task 1", "running")]],
    ["the task a failed run cut", [phase("error"), runTask("Task 1", "error")]],
    ["the task a stopped run cut", [phase("stopped"), runTask("Task 1", "stopped")]],
    ["the next task to do", [runTask("Task 0", "done"), runTask("Task 1"), runTask("Task 2")]],
    [
      "the next line of the nested list, before the following phase",
      [phase("done"), runTask("Phase 2 : revue"), runTask("Task 1")],
    ],
  ])("picks %s", (_label, tasks) => {
    const current = currentTaskOf(tasks)

    expect(current?.label).toBe("Task 1")
  })

  it("picks none once every task is done", () => {
    const tasks = [runTask("Task 1", "done"), runTask("Task 2", "done")]

    const current = currentTaskOf(tasks)

    expect(current).toBeNull()
  })
})

describe("sessionProgressOf", () => {
  it("counts the finished tasks of the list a session holds", () => {
    const tasks = [runTask("Lire le dépôt", "done"), runTask("Écrire les constats")]

    const progress = sessionProgressOf(tasks)

    expect(progress).toMatchObject({ done: 1, total: 2, label: "Tâches de la session : 1 sur 2" })
  })

  it("has nothing to show for a session without task list", () => {
    expect(sessionProgressOf(null)).toBeNull()
  })
})
