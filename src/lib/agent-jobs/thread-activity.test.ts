import { describe, expect, it } from "vitest"

import { status, THREAD_AT, tool } from "@/testing/thread-entries"
import { agentStep, toolStep } from "@/testing/thread-steps"

import { reduceThread, type Thread } from "./thread"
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

const runningStep = toolStep({ callId: "c1", state: "running" })

const stepThread = threadOf({ items: [{ kind: "steps", steps: [runningStep] }] })

describe("threadActivityOf", () => {
  it.each([
    {
      said: "shows the working marker during a silence of a running run",
      thread: threadOf(),
      lastTextAt: SILENT_SINCE,
      expected: "working",
    },
    {
      said: "reports writing while a message arrives",
      thread: threadOf(),
      lastTextAt: JUST_NOW,
      expected: "writing",
    },
    {
      said: "hides the marker while a tool step runs",
      thread: stepThread,
      lastTextAt: null,
      expected: null,
    },
  ])("$said", ({ thread, lastTextAt, expected }) => {
    const activity = threadActivityOf(thread, lastTextAt, NOW)

    expect(activity).toBe(expected)
  })

  it("keeps the marker while only a hidden tool runs", () => {
    const entries = [
      status("run-1", "running"),
      tool("run-1", "call-1", "started", THREAD_AT, null, { name: "ToolSearch" }),
    ]
    const thread = reduceThread(entries, { quotaResetsAt: null })

    const activity = threadActivityOf(thread, null, NOW)

    expect(activity).toBe("working")
  })

  it("does not count a running agent as a running step", () => {
    const thread = threadOf({
      items: [
        {
          kind: "steps",
          steps: [
            agentStep({ id: "a1", state: "running", steps: [{ ...runningStep, agentId: "a1" }] }),
          ],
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
