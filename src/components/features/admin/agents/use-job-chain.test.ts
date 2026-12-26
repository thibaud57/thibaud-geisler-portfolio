import { act, renderHook, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/server/actions/agent-jobs", () => ({ readJobRunChain: vi.fn() }))
vi.mock("./use-run-events", () => ({ useRunEvents: () => ({ entries: [], failed: false }) }))

import { readJobRunChain } from "@/server/actions/agent-jobs"
import { RUN_1, RUN_2 } from "@/testing/agent-os-fixtures"

import { useRunChain } from "./use-job-chain"

const chainOf = (runIds: readonly string[]) => ({
  ok: true as const,
  value: { runIds, status: "waiting" as const, quotaResetsAt: null },
})

describe("useRunChain", () => {
  it("reloads from the latest run of the chain, so a follow-up is kept", async () => {
    vi.mocked(readJobRunChain).mockResolvedValueOnce(chainOf([RUN_1]))
    const { result } = renderHook(() => useRunChain(RUN_1))
    await waitFor(() => {
      expect(result.current.latestRunId).toBe(RUN_1)
    })
    act(() => {
      result.current.follow(RUN_2)
    })
    vi.mocked(readJobRunChain).mockResolvedValueOnce(chainOf([RUN_1, RUN_2]))

    act(() => {
      result.current.reload()
    })

    await waitFor(() => {
      expect(readJobRunChain).toHaveBeenLastCalledWith(RUN_2)
    })
    expect(result.current.latestRunId).toBe(RUN_2)
  })
})
