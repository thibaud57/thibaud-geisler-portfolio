import { act, renderHook, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/server/actions/agent-jobs", () => ({ readJobRunChain: vi.fn() }))
vi.mock("./use-run-events", () => ({ useRunEvents: () => ({ entries: [], failed: false }) }))

import { readJobRunChain } from "@/server/actions/agent-jobs"

import { useJobChain } from "./use-job-chain"

const RUN_1 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b11"
const RUN_2 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b12"

const chainOf = (runIds: readonly string[]) => ({
  ok: true as const,
  value: { runIds, status: "waiting" as const, quotaResetsAt: null },
})

describe("useJobChain", () => {
  it("reloads from the latest run of the chain, so a follow-up is kept", async () => {
    vi.mocked(readJobRunChain).mockResolvedValueOnce(chainOf([RUN_1]))
    const { result } = renderHook(() => useJobChain(RUN_1))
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
