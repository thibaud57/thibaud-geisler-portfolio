import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/queries/job-runs", () => ({ findActiveJobRuns: vi.fn() }))

import type { ActiveJobRun } from "@/lib/agent-jobs/active-runs"
import { getCurrentUser } from "@/lib/get-current-user"
import { activeRunsResponseSchema } from "@/lib/schemas/active-runs"
import { findActiveJobRuns } from "@/server/queries/job-runs"
import { fail, ok } from "@/server/result"
import { RUN_1 } from "@/testing/agent-os-fixtures"

import { GET } from "./route"

const activeRun = (): ActiveJobRun => ({
  runId: RUN_1,
  job: "ENRICH_COMPANY",
  status: "running",
  createdAt: new Date("2026-12-04T10:00:00.000Z"),
  target: { kind: "company", id: "company-1" },
  targetLabel: "Acme",
})

describe("GET /admin/api/runs/active", () => {
  it("refuses a request without an admin session before reading any run", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    const response = GET()

    await expect(response).rejects.toThrow("unauthorized")
    expect(findActiveJobRuns).not.toHaveBeenCalled()
  })

  it("renders the runs in a body the browser reads back as the same runs", async () => {
    vi.mocked(findActiveJobRuns).mockResolvedValueOnce(ok([activeRun()]))

    const response = await GET()

    expect(response.status).toBe(200)
    expect(activeRunsResponseSchema.parse(await response.json())).toEqual({
      ok: true,
      runs: [activeRun()],
    })
  })

  it("answers 503 without any run when agent-os cannot be read", async () => {
    vi.mocked(findActiveJobRuns).mockResolvedValueOnce(fail({ code: "agent_os_unavailable" }))

    const response = await GET()

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ ok: false })
  })
})
