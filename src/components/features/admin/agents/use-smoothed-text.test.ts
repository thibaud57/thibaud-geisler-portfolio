import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { SMOOTH_DRAIN_MS } from "@/lib/agent-jobs/smooth-text"

import { useSmoothedText } from "./use-smoothed-text"

const BLOCK = "un mot de plus ".repeat(20)

const advance = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe("useSmoothedText", () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("keeps typing when the last block of a run follows the previous one closely", () => {
    const { result, rerender } = renderHook(useSmoothedText, { initialProps: BLOCK })
    advance(SMOOTH_DRAIN_MS)
    rerender(BLOCK.repeat(2))
    advance(20)
    rerender(BLOCK.repeat(3))
    advance(60)
    const midway = result.current.length

    advance(SMOOTH_DRAIN_MS)

    expect(midway).toBeLessThan(BLOCK.length * 2)
    expect(result.current).toBe(BLOCK.repeat(3))
  })

  it("shows the blocks of a replay whole", () => {
    const { result, rerender } = renderHook(useSmoothedText, { initialProps: BLOCK })
    advance(5)
    rerender(BLOCK.repeat(2))
    advance(5)
    rerender(BLOCK.repeat(3))

    advance(60)

    expect(result.current).toBe(BLOCK.repeat(3))
  })
})
