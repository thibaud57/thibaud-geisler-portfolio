import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/server/agent-os/client", async (original) => ({
  ...(await original<typeof import("@/server/agent-os/client")>()),
  createRun: vi.fn(),
  getRun: vi.fn(),
}))

import { createRun, getRun, type AgentOsRun } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import { agentOsRun, quota, runNotFound, unreachable } from "@/testing/agent-os-fixtures"
import { companyIdOf, prisma, resetDatabase, seedCompany } from "@/testing/prisma"

import { launchCompanyEnrichment } from "./agent-jobs"
import { latestRunIdOf, recordJobRun, type JobRunTarget } from "./job-runs"

const RUN_1 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b11"
const RUN_2 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b12"

async function companyTarget(overrides: Parameters<typeof seedCompany>[0] = {}) {
  const company = await seedCompany(overrides)
  return { kind: "company", companyId: companyIdOf(company) } as const satisfies JobRunTarget
}

const countRuns = () => prisma.crmJobRun.count()

beforeEach(async () => {
  await resetDatabase()
})

describe("launchCompanyEnrichment", () => {
  it("refuses a launch while the latest run of the company is active", async () => {
    const target = await companyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    vi.mocked(getRun).mockResolvedValueOnce(ok(agentOsRun({ id: "run-1", status: "waiting" })))

    const launched = await launchCompanyEnrichment(target.companyId, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "run_active" } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("refuses a company deleted in the meantime, without calling agent-os", async () => {
    const target = await companyTarget()
    await prisma.company.delete({ where: { id: target.companyId } })

    const launched = await launchCompanyEnrichment(target.companyId, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "company_gone" } })
    expect(createRun).not.toHaveBeenCalled()
    expect(getRun).not.toHaveBeenCalled()
  })

  it.each([
    ["agent-os refuses for quota", quota],
    ["agent-os is unreachable", unreachable],
  ])("records nothing when %s", async (_label, refusal) => {
    const target = await companyTarget()
    vi.mocked(createRun).mockResolvedValueOnce(refusal())

    const launched = await launchCompanyEnrichment(target.companyId, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "agent_os", error: refusal().error } })
    expect(await countRuns()).toBe(0)
  })

  it("creates the run and records it for the company", async () => {
    const target = await companyTarget()
    vi.mocked(createRun).mockResolvedValueOnce(
      ok({ run: agentOsRun({ id: RUN_1 }), created: true }),
    )

    const launched = await launchCompanyEnrichment(target.companyId, "key-1")

    expect(launched).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(createRun).toHaveBeenCalledWith(
      { type: "enrich_company", company_id: target.companyId },
      "key-1",
    )
    expect(await latestRunIdOf("ENRICH_COMPANY", target)).toBe(RUN_1)
  })

  it("records a run that agent-os replayed, in case the first launch failed before writing", async () => {
    const target = await companyTarget()
    vi.mocked(createRun).mockResolvedValueOnce(
      ok({ run: agentOsRun({ id: RUN_1 }), created: false }),
    )

    const launched = await launchCompanyEnrichment(target.companyId, "key-1")

    expect(launched).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(await latestRunIdOf("ENRICH_COMPANY", target)).toBe(RUN_1)
  })

  it.each([
    ["finished", ok(agentOsRun({ id: "run-1", status: "done" }))],
    ["failed", ok(agentOsRun({ id: "run-1", status: "failed" }))],
    ["interrupted", ok(agentOsRun({ id: "run-1", status: "interrupted" }))],
    ["purged", runNotFound()],
  ])("launches when the previous run is %s", async (_label, previous) => {
    const target = await companyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    vi.mocked(getRun).mockResolvedValueOnce(previous)
    vi.mocked(createRun).mockResolvedValueOnce(
      ok({ run: agentOsRun({ id: RUN_2 }), created: true }),
    )

    const launched = await launchCompanyEnrichment(target.companyId, "key-1")

    expect(launched).toEqual({ ok: true, value: { runId: RUN_2 } })
  })

  it("refuses a launch it cannot check against the previous run", async () => {
    const target = await companyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    vi.mocked(getRun).mockResolvedValueOnce(unreachable())

    const launched = await launchCompanyEnrichment(target.companyId, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "agent_os", error: unreachable().error } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("creates one run when two launches with different keys race for the same company", async () => {
    const target = await companyTarget()
    const created = new Map<string, AgentOsRun>()
    vi.mocked(createRun).mockImplementation(async () => {
      // La latence d'agent-os laisse le second lancement lire « aucun run actif » si rien ne le retient.
      await new Promise((resolve) => setTimeout(resolve, 100))
      const run = agentOsRun({ id: `run-${String(created.size + 1)}`, status: "running" })
      created.set(run.id, run)
      return ok({ run, created: true })
    })
    vi.mocked(getRun).mockImplementation((runId) => {
      const run = created.get(runId)
      return Promise.resolve(run === undefined ? runNotFound() : ok(run))
    })

    const launches = await Promise.all([
      launchCompanyEnrichment(target.companyId, "key-tab-1"),
      launchCompanyEnrichment(target.companyId, "key-tab-2"),
    ])

    expect(createRun).toHaveBeenCalledTimes(1)
    expect(launches).toContainEqual({ ok: true, value: { runId: "run-1" } })
    expect(launches).toContainEqual({ ok: false, error: { code: "run_active" } })
    expect(await countRuns()).toBe(1)
  })

  it("launches two different companies at the same time", async () => {
    const acme = await companyTarget()
    const globex = await companyTarget({ slug: "globex", name: "Globex" })
    vi.mocked(createRun).mockImplementation(async (_request, idempotencyKey) => {
      await new Promise((resolve) => setTimeout(resolve, 50))
      return ok({ run: agentOsRun({ id: `run-${idempotencyKey}` }), created: true })
    })

    const launches = await Promise.all([
      launchCompanyEnrichment(acme.companyId, "key-1"),
      launchCompanyEnrichment(globex.companyId, "key-2"),
    ])

    expect(launches.every((launched) => launched.ok)).toBe(true)
    expect(createRun).toHaveBeenCalledTimes(2)
  })
})
