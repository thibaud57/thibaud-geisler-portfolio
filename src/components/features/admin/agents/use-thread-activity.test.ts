import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { Thread } from "@/lib/agent-jobs/thread"
import { WORKING_SILENCE_MS } from "@/lib/agent-jobs/thread-activity"

import { useThreadActivity } from "./use-thread-activity"

const threadOf = (markdown: string, status: Thread["status"] = "running"): Thread => ({
  items: [{ kind: "text", markdown }],
  status,
  pending: { kind: "none" },
  tasks: [],
})

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

// Le texte déjà là au montage ne date de rien : seul le bloc suivant compte comme un texte qui arrive.
const renderWriting = () => {
  const view = renderHook((thread: Thread) => useThreadActivity(thread, false), {
    initialProps: threadOf("Je lis"),
  })
  advance(0)
  view.rerender(threadOf("Je lis le dépôt"))
  advance(0)
  return view
}

describe("useThreadActivity", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("says the run works again one second after the last text", () => {
    const { result } = renderWriting()
    advance(WORKING_SILENCE_MS - 1)
    const beforeSilence = result.current

    advance(1)

    expect([beforeSilence, result.current]).toEqual(["writing", "working"])
  })

  it("drops the working state at the next text and counts the second from it", () => {
    const { result, rerender } = renderWriting()
    advance(WORKING_SILENCE_MS)

    rerender(threadOf("Je lis le dépôt et ses docs"))
    advance(WORKING_SILENCE_MS - 1)

    expect(result.current).toBe("writing")
  })

  it("forgets the last text when the run waits and starts again", () => {
    const { result, rerender } = renderWriting()
    rerender(threadOf("Je lis le dépôt", "waiting"))
    advance(0)

    rerender(threadOf("Je lis le dépôt"))
    advance(0)

    expect(result.current).toBe("working")
  })
})
