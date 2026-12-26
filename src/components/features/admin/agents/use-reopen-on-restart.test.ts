import { renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import type { RunStatus } from "@/generated/agent-os"
import { activeDevRun } from "@/testing/active-runs"

import { useActiveRuns } from "./ActiveRunsProvider"
import { useReopenOnRestart } from "./use-reopen-on-restart"

vi.mock("./ActiveRunsProvider", () => ({ useActiveRuns: vi.fn() }))

type Step = readonly [listed: RunStatus | null, thread: RunStatus | null]

// `listed` : état du run au panneau, `null` quand il n'y est plus ; `thread` : état que montre le fil
const restartsOver = (steps: readonly Step[]): number => {
  const onRestart = vi.fn()
  const play = ([listed]: Step) => {
    vi.mocked(useActiveRuns).mockReturnValue({
      runs: listed === null ? [] : [activeDevRun({ runId: "run-1", status: listed })],
      refresh: vi.fn(),
    })
  }
  const [first, ...rest] = steps
  if (first) play(first)
  const { rerender } = renderHook(
    ({ status }: { status: RunStatus | null }) => {
      useReopenOnRestart("run-1", status, onRestart)
    },
    { initialProps: { status: first?.[1] ?? null } },
  )
  for (const step of rest) {
    play(step)
    rerender({ status: step[1] })
  }
  return onRestart.mock.calls.length
}

describe("useReopenOnRestart", () => {
  it.each([
    ["runs again", "running"],
    ["is already done", null],
  ] as const)("reopens a failed thread whose run, retried elsewhere, %s", (_label, listed) => {
    const restarts = restartsOver([
      ["failed", "failed"],
      [listed, "failed"],
    ])

    expect(restarts).toBe(1)
  })

  it.each<[string, readonly Step[]]>([
    [
      "ignores a reading older than the failure",
      [
        ["running", "running"],
        ["running", "failed"],
        ["failed", "failed"],
      ],
    ],
    [
      "does not mistake a second failure for a restart",
      [
        ["failed", "queued"],
        ["running", "running"],
        ["running", "failed"],
      ],
    ],
  ])("%s", (_label, steps) => {
    const restarts = restartsOver(steps)

    expect(restarts).toBe(0)
  })
})
