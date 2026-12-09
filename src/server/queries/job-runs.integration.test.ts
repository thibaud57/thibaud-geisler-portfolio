import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }))
vi.mock("@/server/agent-os/client", async (original) => ({
  ...(await original<typeof import("@/server/agent-os/client")>()),
  getRun: vi.fn(),
}))

import { getRun } from "@/server/agent-os/client"
import { latestRunOf, recordFinalStatus, recordJobRun } from "@/server/crm/job-runs"
import { ok } from "@/server/result"
import { agentOsRun, RUN_1, runNotFound, unreachable } from "@/testing/agent-os-fixtures"
import { PAGE_TARGET, prisma, resetDatabase, seedCompanyTarget } from "@/testing/prisma"

import { findActiveJobRuns } from "./job-runs"

const NOW = new Date("2026-12-04T12:00:00Z")

const seedEnrichment = async () => {
  const target = await seedCompanyTarget()
  await recordJobRun({ runId: RUN_1, job: "ENRICH_COMPANY", target })
  return target
}

beforeEach(async () => {
  await resetDatabase(["Company", "CrmJobRun"])
})

describe("findActiveJobRuns", () => {
  it("lists an active run under the name of its record", async () => {
    const target = await seedEnrichment()
    vi.mocked(getRun).mockResolvedValue(ok(agentOsRun({ id: RUN_1, status: "running" })))

    const runs = await findActiveJobRuns(NOW)

    expect(runs).toMatchObject({
      ok: true,
      value: [
        {
          runId: RUN_1,
          job: "ENRICH_COMPANY",
          status: "running",
          target: { kind: "company", id: target.companyId },
          targetLabel: "Acme",
        },
      ],
    })
  })

  it.each([
    ["a run that ended well", () => ok(agentOsRun({ id: RUN_1, status: "done" }))],
    ["a run purged by agent-os", () => runNotFound()],
  ])("leaves out %s", async (_label, response) => {
    await seedEnrichment()
    vi.mocked(getRun).mockResolvedValue(response())

    const runs = await findActiveJobRuns(NOW)

    expect(runs).toEqual({ ok: true, value: [] })
  })

  it("keeps the final status of a run read failed, and reads it no more", async () => {
    const target = await seedEnrichment()
    vi.mocked(getRun).mockResolvedValue(ok(agentOsRun({ id: RUN_1, status: "failed" })))
    await findActiveJobRuns(NOW)

    const runs = await findActiveJobRuns(NOW)

    expect(runs).toMatchObject({
      ok: true,
      value: [{ runId: RUN_1, status: "failed", targetLabel: "Acme" }],
    })
    expect(await latestRunOf("ENRICH_COMPANY", target)).toEqual({
      runId: RUN_1,
      finalStatus: "FAILED",
    })
    expect(getRun).toHaveBeenCalledTimes(1)
  })

  it("takes a stored final status as the state of the run, without reading agent-os", async () => {
    await seedEnrichment()
    await recordFinalStatus(RUN_1, "INTERRUPTED")

    const runs = await findActiveJobRuns(NOW)

    expect(runs).toMatchObject({ ok: true, value: [{ runId: RUN_1, status: "interrupted" }] })
    expect(getRun).not.toHaveBeenCalled()
  })

  it("fails as a whole when agent-os cannot be read", async () => {
    await seedEnrichment()
    vi.mocked(getRun).mockResolvedValue(unreachable())

    const runs = await findActiveJobRuns(NOW)

    expect(runs).toEqual({ ok: false, error: { code: "agent_os_unavailable" } })
  })

  it("names an addition tied to no record by the target of its request", async () => {
    await recordJobRun({ runId: RUN_1, job: "ADD_LEAD", target: PAGE_TARGET })
    vi.mocked(getRun).mockResolvedValue(
      ok(
        agentOsRun({
          id: RUN_1,
          status: "running",
          request: { type: "add_lead", name: "Jane Roe", company: "Vandelay" },
        }),
      ),
    )

    const runs = await findActiveJobRuns(NOW)

    expect(runs).toMatchObject({
      ok: true,
      value: [{ target: { kind: "addition", runId: RUN_1 }, targetLabel: "Jane Roe · Vandelay" }],
    })
  })

  it("ignores a run older than the retention of runs, without reading it", async () => {
    await seedEnrichment()
    await prisma.crmJobRun.update({
      where: { runId: RUN_1 },
      data: { createdAt: new Date("2026-10-01T00:00:00Z") },
    })

    const runs = await findActiveJobRuns(NOW)

    expect(runs).toEqual({ ok: true, value: [] })
    expect(getRun).not.toHaveBeenCalled()
  })
})
