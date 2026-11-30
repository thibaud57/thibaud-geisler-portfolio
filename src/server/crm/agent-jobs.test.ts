import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/server/agent-os/client", () => ({
  AGENT_OS_TIMEOUT_MS: 10_000,
  createRun: vi.fn(),
  getRun: vi.fn(),
}))

import { getRun } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import { agentOsRun, runNotFound, unreachable } from "@/testing/agent-os-fixtures"

import { readRunChain } from "./agent-jobs"

const RUN_1 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b11"
const RUN_2 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b12"
const RUN_3 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b13"

describe("readRunChain", () => {
  it("lists the runs of a chain of follow-ups from the oldest to the latest", async () => {
    vi.mocked(getRun)
      .mockResolvedValueOnce(
        ok(
          agentOsRun({ id: RUN_3, status: "waiting", parent_run_id: RUN_2, quota_resets_at: null }),
        ),
      )
      .mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2, status: "done", parent_run_id: RUN_1 })))
      .mockResolvedValueOnce(ok(agentOsRun({ id: RUN_1, status: "done", parent_run_id: null })))

    const result = await readRunChain(RUN_3)

    expect(result).toEqual({
      ok: true,
      value: { runIds: [RUN_1, RUN_2, RUN_3], status: "waiting", quotaResetsAt: null },
    })
  })

  it("starts the chain at the oldest readable run when a parent was purged", async () => {
    vi.mocked(getRun)
      .mockResolvedValueOnce(ok(agentOsRun({ id: RUN_3, status: "done", parent_run_id: RUN_2 })))
      .mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2, status: "done", parent_run_id: RUN_1 })))
      .mockResolvedValueOnce(runNotFound())

    const result = await readRunChain(RUN_3)

    expect(result).toEqual({
      ok: true,
      value: { runIds: [RUN_2, RUN_3], status: "done", quotaResetsAt: null },
    })
  })

  it("reports the status and the quota reset of the requested run", async () => {
    vi.mocked(getRun).mockResolvedValueOnce(
      ok(
        agentOsRun({
          id: RUN_1,
          status: "interrupted",
          quota_resets_at: "2026-11-30T14:00:00Z",
        }),
      ),
    )

    const result = await readRunChain(RUN_1)

    expect(result).toEqual({
      ok: true,
      value: { runIds: [RUN_1], status: "interrupted", quotaResetsAt: "2026-11-30T14:00:00Z" },
    })
  })

  it("fails when the requested run is purged", async () => {
    vi.mocked(getRun).mockResolvedValueOnce(runNotFound())

    const result = await readRunChain(RUN_1)

    expect(result).toEqual(runNotFound())
  })

  it("fails when a parent cannot be read for another reason", async () => {
    vi.mocked(getRun)
      .mockResolvedValueOnce(ok(agentOsRun({ id: RUN_2, status: "done", parent_run_id: RUN_1 })))
      .mockResolvedValueOnce(unreachable())

    const result = await readRunChain(RUN_2)

    expect(result).toEqual(unreachable())
  })
})
