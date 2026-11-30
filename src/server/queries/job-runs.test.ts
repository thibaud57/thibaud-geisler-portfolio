import { describe, expect, it, vi } from "vitest"

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }))

vi.mock("@/lib/logger", () => ({ logger: { warn } }))
vi.mock("@/server/agent-os/client", () => ({ getRun: vi.fn() }))
vi.mock("@/server/crm/job-runs", () => ({ latestCompanyRunIds: vi.fn() }))

import { companyIdSchema } from "@/lib/ids"
import { getRun } from "@/server/agent-os/client"
import { latestCompanyRunIds } from "@/server/crm/job-runs"
import { ok } from "@/server/result"
import { agentOsRun, runNotFound, unreachable } from "@/testing/agent-os-fixtures"

import { findCompanyLastRuns } from "./job-runs"

const COMPANY_A = companyIdSchema.parse("company-a")
const COMPANY_B = companyIdSchema.parse("company-b")

describe("findCompanyLastRuns", () => {
  it("leaves out a run purged by agent-os without logging it", async () => {
    vi.mocked(latestCompanyRunIds).mockResolvedValueOnce(
      new Map([
        [COMPANY_A, "run-a"],
        [COMPANY_B, "run-b"],
      ]),
    )
    vi.mocked(getRun).mockImplementation((runId) =>
      Promise.resolve(
        runId === "run-a" ? ok(agentOsRun({ id: "run-a", status: "running" })) : runNotFound(),
      ),
    )

    const lastRuns = await findCompanyLastRuns("ENRICH_COMPANY")

    expect(lastRuns).toEqual({ [COMPANY_A]: { runId: "run-a", status: "running" } })
    expect(warn).not.toHaveBeenCalled()
  })

  it("returns an empty object and logs a single warning when agent-os is unreachable", async () => {
    vi.mocked(latestCompanyRunIds).mockResolvedValueOnce(
      new Map([
        [COMPANY_A, "run-a"],
        [COMPANY_B, "run-b"],
      ]),
    )
    vi.mocked(getRun).mockResolvedValue(unreachable())

    const lastRuns = await findCompanyLastRuns("ENRICH_COMPANY")

    expect(lastRuns).toEqual({})
    expect(warn).toHaveBeenCalledExactlyOnceWith({
      event: "agent_job:last_runs_unavailable",
      job: "ENRICH_COMPANY",
      failed: 2,
      total: 2,
    })
  })
})
