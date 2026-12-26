import { describe, expect, it, vi } from "vitest"

vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/queries/active-runs", () => ({ findActiveRuns: vi.fn() }))

import type { ActiveRun } from "@/lib/agent-jobs/active-runs"
import { getCurrentUser } from "@/lib/get-current-user"
import { activeAuditRun, activeDevRun, activeSessionRun } from "@/testing/active-runs"
import { activeRunsResponseSchema } from "@/lib/schemas/active-runs"
import { findActiveRuns } from "@/server/queries/active-runs"
import { fail, ok } from "@/server/result"
import { RUN_1, RUN_2 } from "@/testing/agent-os-fixtures"

import { GET } from "./route"

const jobRun = (): ActiveRun => ({
  kind: "job",
  runId: RUN_1,
  job: "ENRICH_COMPANY",
  status: "running",
  createdAt: new Date("2026-12-04T10:00:00.000Z"),
  target: { kind: "company", id: "company-1" },
  targetLabel: "Acme",
})

const devRun = (): ActiveRun =>
  activeDevRun({ runId: RUN_2, status: "waiting", progress: { done: 2, running: 1, total: 5 } })

describe("GET /admin/api/runs/active", () => {
  it("refuses a request without an admin session before reading any run", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("unauthorized"))

    const response = GET()

    await expect(response).rejects.toThrow("unauthorized")
    expect(findActiveRuns).not.toHaveBeenCalled()
  })

  it("renders the runs in a body the browser reads back as the same runs", async () => {
    const runs = [jobRun(), devRun(), activeAuditRun(), activeSessionRun()]
    vi.mocked(findActiveRuns).mockResolvedValueOnce(ok(runs))

    const response = await GET()

    expect(response.status).toBe(200)
    expect(activeRunsResponseSchema.parse(await response.json())).toEqual({
      ok: true,
      runs,
    })
  })

  it("answers 503 without any run when agent-os cannot be read", async () => {
    vi.mocked(findActiveRuns).mockResolvedValueOnce(fail({ code: "agent_os_unavailable" }))

    const response = await GET()

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ ok: false })
  })
})
