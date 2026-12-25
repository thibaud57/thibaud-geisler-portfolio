import { act, renderHook } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { devAuditIdSchema } from "@/lib/ids"
import { relaunchAuditAction } from "@/server/actions/dev-audits"
import { activeAuditRun } from "@/testing/active-runs"

import { useRelaunchAudit } from "./use-relaunch-audit"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/server/actions/dev-audits", () => ({ relaunchAuditAction: vi.fn() }))
vi.mock("@/components/features/admin/agents/ActiveRunsProvider", () => ({
  useActiveRuns: () => ({ refresh: vi.fn() }),
}))
vi.mock("@/components/features/admin/agents/AgentPanelProvider", () => ({ useJobThread: vi.fn() }))

const failedRun = (runId: string) => activeAuditRun({ runId, status: "failed" })

describe("useRelaunchAudit", () => {
  it("replays the key of a failed run and takes another one for the next failed run", async () => {
    // Réponse perdue ou refus : la clé reste, seul un nouvel échec doit en faire une autre.
    vi.mocked(relaunchAuditAction).mockResolvedValue({ ok: false, message: "Refusé" })
    const { result } = renderHook(() => useRelaunchAudit(createIdempotencyKeys()))

    await act(() => result.current(failedRun("run-1")))
    await act(() => result.current(failedRun("run-1")))
    await act(() => result.current(failedRun("run-2")))

    const [first, replayed, next] = vi
      .mocked(relaunchAuditAction)
      .mock.calls.map(([, , key]) => key)
    expect(replayed).toBe(first)
    expect(next).not.toBe(first)
  })

  it("relaunches an audit of its own kind", async () => {
    vi.mocked(relaunchAuditAction).mockResolvedValue({ ok: false, message: "Refusé" })
    const { result } = renderHook(() => useRelaunchAudit(createIdempotencyKeys()))

    await act(() => result.current(activeAuditRun({ status: "failed" }, "d1", "SITE")))

    expect(relaunchAuditAction).toHaveBeenCalledWith("d1", "SITE", expect.any(String))
  })

  it("resolves to the new audit once relaunched and to nothing when refused", async () => {
    const id = devAuditIdSchema.parse("a2")
    vi.mocked(relaunchAuditAction)
      .mockResolvedValueOnce({ ok: false, message: "Refusé" })
      .mockResolvedValueOnce({ ok: true, value: { id, runId: "run-2" } })
    const { result } = renderHook(() => useRelaunchAudit(createIdempotencyKeys()))

    const refused = await act(() => result.current(failedRun("run-1")))
    const relaunched = await act(() => result.current(failedRun("run-1")))

    expect([refused, relaunched]).toEqual([null, id])
  })
})
