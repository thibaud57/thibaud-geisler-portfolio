import { describe, expect, it } from "vitest"

import type { Thread } from "./thread"
import { threadActivityOf, WORKING_SILENCE_MS } from "./thread-activity"

const NOW = 100_000
const SILENT_SINCE = NOW - WORKING_SILENCE_MS
const JUST_NOW = SILENT_SINCE + 1

const threadOf = (overrides: Partial<Thread> = {}) => ({
  items: [],
  status: "running" as const,
  pending: { kind: "none" as const },
  ...overrides,
})

const stepThread = threadOf({
  items: [
    {
      kind: "steps",
      steps: [
        { callId: "c1", toolName: "WebFetch", label: "Page", state: "running", durationMs: null },
      ],
    },
  ],
})

describe("threadActivityOf", () => {
  it("shows the working marker during a silence of a running run", () => {
    const activity = threadActivityOf(threadOf(), SILENT_SINCE, NOW)

    expect(activity).toBe("working")
  })

  it("reports writing while a message arrives", () => {
    const activity = threadActivityOf(threadOf(), JUST_NOW, NOW)

    expect(activity).toBe("writing")
  })

  it("hides the marker while a tool step runs", () => {
    const activity = threadActivityOf(stepThread, null, NOW)

    expect(activity).toBeNull()
  })

  it("keeps the marker while only tasks run", () => {
    const thread = threadOf({
      items: [
        {
          kind: "tasks",
          tasks: [{ label: "Phase 1", state: "running", durationMs: null }],
          startedAt: null,
          endedAt: null,
        },
        {
          kind: "agents",
          agents: [{ id: "a1", label: "Revue", state: "running", durationMs: null }],
        },
      ],
    })

    const activity = threadActivityOf(thread, null, NOW)

    expect(activity).toBe("working")
  })

  it.each(["queued", "waiting", "done", "failed", "interrupted"] as const)(
    "shows nothing on a %s run",
    (status) => {
      const activity = threadActivityOf(threadOf({ status }), JUST_NOW, NOW)

      expect(activity).toBeNull()
    },
  )

  it.each([
    { kind: "question", question: "Laquelle ?" },
    { kind: "approval", approvalId: "ap1" },
  ] as const)("hides the marker while a $kind waits", (pending) => {
    const activity = threadActivityOf(threadOf({ pending }), null, NOW)

    expect(activity).toBeNull()
  })
})
