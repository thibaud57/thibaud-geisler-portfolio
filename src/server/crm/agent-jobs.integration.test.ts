import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/server/agent-os/client", async (original) => ({
  ...(await original<typeof import("@/server/agent-os/client")>()),
  createRun: vi.fn(),
  getRun: vi.fn(),
}))

import { createRun, getRun, type AgentOsRun } from "@/server/agent-os/client"
import { opportunityIdSchema } from "@/lib/ids"
import { ok } from "@/server/result"
import {
  agentOsRun,
  quota,
  RUN_1,
  RUN_2,
  runNotFound,
  unreachable,
} from "@/testing/agent-os-fixtures"
import {
  idOf,
  PAGE_TARGET,
  prisma,
  resetDatabase,
  seedCandidateTarget,
  seedCompanyTarget,
  seedMissionTarget,
  seedOptedOutLead,
  seedPerson,
  seedPersonTarget,
} from "@/testing/prisma"

import { followUpRefusalOf, launchJob } from "./agent-jobs"
import { latestRunIdOf, latestRunOfTarget, recordJobRun } from "./job-runs"

const countRuns = () => prisma.crmJobRun.count()

const created = (id: string, replayed = false) =>
  ok({ run: agentOsRun({ id }), created: !replayed })

const running = (runId: string) => ok(agentOsRun({ id: runId, status: "running" }))

// La latence d'agent-os laisse le second lancement lire « aucun run actif » si rien ne le retient.
function useSlowAgentOs() {
  const runs = new Map<string, AgentOsRun>()
  vi.mocked(createRun).mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100))
    const run = agentOsRun({ id: `run-${String(runs.size + 1)}`, status: "running" })
    runs.set(run.id, run)
    return ok({ run, created: true })
  })
  vi.mocked(getRun).mockImplementation((runId) => {
    const run = runs.get(runId)
    return Promise.resolve(run === undefined ? runNotFound() : ok(run))
  })
}

beforeEach(async () => {
  await resetDatabase([
    "Company",
    "Contact",
    "CrmJobRun",
    "Lead",
    "Opportunity",
    "Person",
    "SourcingCandidate",
  ])
})

describe("launchJob on a company", () => {
  it("refuses a launch while the latest run of the company is active", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    vi.mocked(getRun).mockResolvedValueOnce(ok(agentOsRun({ id: "run-1", status: "waiting" })))

    const launched = await launchJob(
      { job: "ENRICH_COMPANY", companyId: target.companyId },
      "key-1",
    )

    expect(launched).toEqual({ ok: false, error: { code: "run_active", job: "ENRICH_COMPANY" } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("refuses the legal entity while another job runs on the same company", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    vi.mocked(getRun).mockResolvedValueOnce(running("run-1"))

    const launched = await launchJob(
      { job: "PREFILL_LEGAL_ENTITY", companyId: target.companyId },
      "key-1",
    )

    expect(launched).toEqual({ ok: false, error: { code: "run_active", job: "ENRICH_COMPANY" } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("refuses a company deleted in the meantime, without calling agent-os", async () => {
    const target = await seedCompanyTarget()
    await prisma.company.delete({ where: { id: target.companyId } })

    const launched = await launchJob(
      { job: "ENRICH_COMPANY", companyId: target.companyId },
      "key-1",
    )

    expect(launched).toEqual({ ok: false, error: { code: "company_gone" } })
    expect(createRun).not.toHaveBeenCalled()
    expect(getRun).not.toHaveBeenCalled()
  })

  it("refuses the legal entity of the owner company but enriches it", async () => {
    const target = await seedCompanyTarget({ types: ["MA_SOCIETE"] })
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1))

    const prefill = await launchJob(
      { job: "PREFILL_LEGAL_ENTITY", companyId: target.companyId },
      "key-1",
    )
    const enrich = await launchJob({ job: "ENRICH_COMPANY", companyId: target.companyId }, "key-2")

    expect(prefill).toEqual({ ok: false, error: { code: "own_company" } })
    expect(enrich).toEqual({ ok: true, value: { runId: RUN_1, targetKind: "company" } })
    expect(createRun).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["agent-os refuses for quota", quota],
    ["agent-os is unreachable", unreachable],
  ])("records nothing when %s", async (_label, refusal) => {
    const target = await seedCompanyTarget()
    vi.mocked(createRun).mockResolvedValueOnce(refusal())

    const launched = await launchJob(
      { job: "ENRICH_COMPANY", companyId: target.companyId },
      "key-1",
    )

    expect(launched).toEqual({ ok: false, error: { code: "agent_os", error: refusal().error } })
    expect(await countRuns()).toBe(0)
  })

  it.each([
    ["ENRICH_COMPANY", (companyId: string) => ({ type: "enrich_company", company_id: companyId })],
    [
      "PREFILL_LEGAL_ENTITY",
      (companyId: string) => ({ type: "prefill_legal_entity", company_id: companyId }),
    ],
  ] as const)("creates the %s run and records it for the company", async (job, request) => {
    const target = await seedCompanyTarget()
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1))

    const launched = await launchJob({ job, companyId: target.companyId }, "key-1")

    expect(launched).toEqual({ ok: true, value: { runId: RUN_1, targetKind: "company" } })
    expect(createRun).toHaveBeenCalledWith(request(target.companyId), "key-1")
    expect(await latestRunIdOf(job, target)).toBe(RUN_1)
  })

  it("records a run that agent-os replayed, in case the first launch failed before writing", async () => {
    const target = await seedCompanyTarget()
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1, true))

    const launched = await launchJob(
      { job: "ENRICH_COMPANY", companyId: target.companyId },
      "key-1",
    )

    expect(launched).toEqual({ ok: true, value: { runId: RUN_1, targetKind: "company" } })
    expect(await latestRunIdOf("ENRICH_COMPANY", target)).toBe(RUN_1)
  })

  it.each([
    ["finished", ok(agentOsRun({ id: "run-1", status: "done" }))],
    ["failed", ok(agentOsRun({ id: "run-1", status: "failed" }))],
    ["interrupted", ok(agentOsRun({ id: "run-1", status: "interrupted" }))],
    ["purged", runNotFound()],
  ])("launches when the previous run is %s", async (_label, previous) => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    vi.mocked(getRun).mockResolvedValueOnce(previous)
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_2))

    const launched = await launchJob(
      { job: "ENRICH_COMPANY", companyId: target.companyId },
      "key-1",
    )

    expect(launched).toEqual({ ok: true, value: { runId: RUN_2, targetKind: "company" } })
  })

  it("refuses a launch it cannot check against the previous run", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    vi.mocked(getRun).mockResolvedValueOnce(unreachable())

    const launched = await launchJob(
      { job: "ENRICH_COMPANY", companyId: target.companyId },
      "key-1",
    )

    expect(launched).toEqual({ ok: false, error: { code: "agent_os", error: unreachable().error } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("creates one run when two launches with different keys race for the same company", async () => {
    const target = await seedCompanyTarget()
    useSlowAgentOs()

    const launches = await Promise.all([
      launchJob({ job: "ENRICH_COMPANY", companyId: target.companyId }, "key-tab-1"),
      launchJob({ job: "PREFILL_LEGAL_ENTITY", companyId: target.companyId }, "key-tab-2"),
    ])

    expect(createRun).toHaveBeenCalledTimes(1)
    expect(launches.filter((launched) => launched.ok)).toHaveLength(1)
    expect(launches.flatMap((launched) => (launched.ok ? [] : [launched.error.code]))).toEqual([
      "run_active",
    ])
    expect(await countRuns()).toBe(1)
  })

  it("launches two different companies at the same time", async () => {
    const acme = await seedCompanyTarget()
    const globex = await seedCompanyTarget({ slug: "globex", name: "Globex" })
    vi.mocked(createRun).mockImplementation(async (_request, idempotencyKey) => {
      await new Promise((resolve) => setTimeout(resolve, 50))
      return created(`run-${idempotencyKey}`)
    })

    const launches = await Promise.all([
      launchJob({ job: "ENRICH_COMPANY", companyId: acme.companyId }, "key-1"),
      launchJob({ job: "ENRICH_COMPANY", companyId: globex.companyId }, "key-2"),
    ])

    expect(launches.every((launched) => launched.ok)).toBe(true)
    expect(createRun).toHaveBeenCalledTimes(2)
  })
})

describe("launchJob on a lead", () => {
  it("creates the qualification run and records it for the person", async () => {
    const target = await seedPersonTarget()
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1))

    const launched = await launchJob({ job: "QUALIFY_LEAD", personId: target.personId }, "key-1")

    expect(launched).toEqual({ ok: true, value: { runId: RUN_1, targetKind: "person" } })
    expect(createRun).toHaveBeenCalledWith(
      { type: "qualify_lead", lead_id: target.personId },
      "key-1",
    )
    expect(await latestRunIdOf("QUALIFY_LEAD", target)).toBe(RUN_1)
  })

  it("refuses a lead who opted out, without calling agent-os", async () => {
    const lead = await seedOptedOutLead()

    const launched = await launchJob({ job: "QUALIFY_LEAD", personId: idOf(lead) }, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "opted_out" } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("refuses a person who is not a lead", async () => {
    const contact = await seedPerson({}, { lead: false, contact: true })

    const launched = await launchJob({ job: "QUALIFY_LEAD", personId: idOf(contact) }, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "lead_gone" } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("refuses a launch while an addition runs on the same lead", async () => {
    const target = await seedPersonTarget()
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target })
    vi.mocked(getRun).mockResolvedValueOnce(running("run-1"))

    const launched = await launchJob({ job: "QUALIFY_LEAD", personId: target.personId }, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "run_active", job: "ADD_LEAD" } })
    expect(createRun).not.toHaveBeenCalled()
  })
})

describe("launchJob on a mission", () => {
  it("records a mission job run on its opportunity with the request sent to agent-os", async () => {
    const target = await seedMissionTarget()
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1))

    const launched = await launchJob(
      { job: "MISSION_CRA", opportunityId: target.opportunityId, day: "2027-03-01" },
      "key-1",
    )

    expect(launched).toEqual({ ok: true, value: { runId: RUN_1, targetKind: "mission" } })
    expect(createRun).toHaveBeenCalledWith(
      { type: "mission_cra", opportunity_id: target.opportunityId, day: "2027-03-01" },
      "key-1",
    )
    expect(await latestRunOfTarget(target)).toEqual({ runId: RUN_1, job: "MISSION_CRA" })
  })

  it("refuses any mission job while another run of the same mission is active", async () => {
    const target = await seedMissionTarget()
    await recordJobRun({ runId: "run-1", job: "MISSION_DAILY_REVIEW", target })
    vi.mocked(getRun).mockResolvedValueOnce(running("run-1"))

    const launched = await launchJob(
      { job: "MISSION_DAILY_WRAP", opportunityId: target.opportunityId },
      "key-1",
    )

    expect(launched).toEqual({
      ok: false,
      error: { code: "run_active", job: "MISSION_DAILY_REVIEW" },
    })
    expect(createRun).not.toHaveBeenCalled()
  })

  it.each([
    ["paused", () => seedMissionTarget({ status: "EN_PAUSE" }).then((t) => t.opportunityId)],
    ["a CDI", () => seedMissionTarget({ contract: "CDI" }).then((t) => t.opportunityId)],
    ["deleted", () => Promise.resolve(opportunityIdSchema.parse("missing-opportunity"))],
  ])(
    "refuses a mission job on an opportunity that is not or no longer a mission (%s)",
    async (_label, opportunityIdOf) => {
      const opportunityId = await opportunityIdOf()

      const launched = await launchJob({ job: "MISSION_DAILY_REVIEW", opportunityId }, "key-1")

      expect(launched).toEqual({ ok: false, error: { code: "mission_gone" } })
      expect(createRun).not.toHaveBeenCalled()
    },
  )

  it("launches a single run under two simultaneous launches on the same mission", async () => {
    const { opportunityId } = await seedMissionTarget()
    useSlowAgentOs()

    const launches = await Promise.all([
      launchJob({ job: "MISSION_DAILY_REVIEW", opportunityId }, "key-tab-1"),
      launchJob({ job: "MISSION_CRA", opportunityId, day: "2027-03-01" }, "key-tab-2"),
    ])

    expect(launches.filter((launched) => launched.ok)).toHaveLength(1)
    expect(launches.flatMap((launched) => (launched.ok ? [] : [launched.error.code]))).toEqual([
      "run_active",
    ])
    expect(await countRuns()).toBe(1)
  })

  it("refuses a follow-up of a mission run once the opportunity is no longer accepted", async () => {
    const target = await seedMissionTarget()
    await recordJobRun({ runId: RUN_1, job: "MISSION_DAILY_REVIEW", target })
    await prisma.opportunity.update({
      where: { id: target.opportunityId },
      data: { status: "EN_PAUSE" },
    })

    const refusal = await followUpRefusalOf({ job: "MISSION_DAILY_REVIEW", target })

    expect(refusal).toEqual({ code: "mission_gone" })
  })
})

describe("launchJob on a page job", () => {
  it.each([
    ["SOURCE_LEADS", { job: "SOURCE_LEADS" }, { type: "source_leads" }],
    ["DAILY_REVIEW", { job: "DAILY_REVIEW" }, { type: "daily_review" }],
    [
      "WEEKLY_REVIEW",
      { job: "WEEKLY_REVIEW", friday: "2026-11-27" },
      { type: "weekly_review", friday: "2026-11-27" },
    ],
  ] as const)("creates the %s run and records it for the page", async (job, launch, request) => {
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1))

    const launched = await launchJob(launch, "key-1")

    expect(launched).toEqual({ ok: true, value: { runId: RUN_1, targetKind: "page" } })
    expect(createRun).toHaveBeenCalledWith(request, "key-1")
    expect(await latestRunIdOf(job, PAGE_TARGET)).toBe(RUN_1)
  })

  it("refuses a sourcing while the last sourcing is active", async () => {
    await recordJobRun({ runId: "run-1", job: "SOURCE_LEADS", target: PAGE_TARGET })
    vi.mocked(getRun).mockResolvedValueOnce(running("run-1"))

    const launched = await launchJob({ job: "SOURCE_LEADS" }, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "run_active", job: "SOURCE_LEADS" } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("launches a sourcing while another page job is active", async () => {
    await recordJobRun({ runId: "run-1", job: "DAILY_REVIEW", target: PAGE_TARGET })
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_2))

    const launched = await launchJob({ job: "SOURCE_LEADS" }, "key-1")

    expect(launched).toEqual({ ok: true, value: { runId: RUN_2, targetKind: "page" } })
    expect(getRun).not.toHaveBeenCalled()
  })

  it("records a replayed page launch", async () => {
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1, true))

    await launchJob({ job: "DAILY_REVIEW" }, "key-1")

    expect(await latestRunIdOf("DAILY_REVIEW", PAGE_TARGET)).toBe(RUN_1)
  })

  it("creates one run when two launches race for the same page job", async () => {
    useSlowAgentOs()

    const launches = await Promise.all([
      launchJob({ job: "DAILY_REVIEW" }, "key-tab-1"),
      launchJob({ job: "DAILY_REVIEW" }, "key-tab-2"),
    ])

    expect(createRun).toHaveBeenCalledTimes(1)
    expect(launches.filter((launched) => launched.ok)).toHaveLength(1)
    expect(await countRuns()).toBe(1)
  })
})

describe("launchJob for an addition", () => {
  it("sends the company and the name, and records the run for the page", async () => {
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1))

    const launched = await launchJob(
      { job: "ADD_LEAD", company: "Acme", name: "Jane Doe" },
      "key-1",
    )

    expect(launched).toEqual({ ok: true, value: { runId: RUN_1, targetKind: "page" } })
    expect(createRun).toHaveBeenCalledWith(
      { type: "add_lead", company: "Acme", name: "Jane Doe" },
      "key-1",
    )
    expect(await latestRunIdOf("ADD_LEAD", PAGE_TARGET)).toBe(RUN_1)
  })

  it("omits the name when there is none", async () => {
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1))

    await launchJob({ job: "ADD_LEAD", company: "Acme", name: null }, "key-1")

    expect(createRun).toHaveBeenCalledWith({ type: "add_lead", company: "Acme" }, "key-1")
  })

  it("launches while an earlier addition is still active", async () => {
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: PAGE_TARGET })
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_2))

    const launched = await launchJob({ job: "ADD_LEAD", company: "Acme", name: null }, "key-1")

    expect(launched).toEqual({ ok: true, value: { runId: RUN_2, targetKind: "page" } })
    expect(getRun).not.toHaveBeenCalled()
  })

  it("records nothing when agent-os refuses", async () => {
    vi.mocked(createRun).mockResolvedValueOnce(quota())

    const launched = await launchJob({ job: "ADD_LEAD", company: "Acme", name: null }, "key-1")

    expect(launched).toEqual({ ok: false, error: { code: "agent_os", error: quota().error } })
    expect(await countRuns()).toBe(0)
  })

  it("records the run for the sourcing candidate it adds", async () => {
    const { candidateId } = await seedCandidateTarget()
    vi.mocked(createRun).mockResolvedValueOnce(created(RUN_1))

    await launchJob({ job: "ADD_LEAD", company: "Acme", name: null, candidateId }, "key-1")

    expect(await latestRunOfTarget({ kind: "candidate", candidateId })).toEqual({
      runId: RUN_1,
      job: "ADD_LEAD",
    })
  })

  it("replaying the same click records no duplicate run", async () => {
    const { candidateId } = await seedCandidateTarget()
    vi.mocked(createRun)
      .mockResolvedValueOnce(created(RUN_1))
      .mockResolvedValueOnce(created(RUN_1, true))
    const launch = { job: "ADD_LEAD", company: "Acme", name: null, candidateId } as const

    const launches = [await launchJob(launch, "key-1"), await launchJob(launch, "key-1")]

    expect(launches.every((launched) => launched.ok)).toBe(true)
    expect(await countRuns()).toBe(1)
  })

  it("refuses an addition while the latest run of the candidate is active", async () => {
    const { candidateId } = await seedCandidateTarget()
    await recordJobRun({
      runId: "run-1",
      job: "ADD_LEAD",
      target: { kind: "candidate", candidateId },
    })
    vi.mocked(getRun).mockResolvedValueOnce(running("run-1"))

    const launched = await launchJob(
      { job: "ADD_LEAD", company: "Acme", name: null, candidateId },
      "key-1",
    )

    expect(launched).toEqual({ ok: false, error: { code: "run_active", job: "ADD_LEAD" } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("creates one run when two additions race for the same candidate", async () => {
    const { candidateId } = await seedCandidateTarget()
    useSlowAgentOs()
    const launch = { job: "ADD_LEAD", company: "Acme", name: null, candidateId } as const

    const launches = await Promise.all([
      launchJob(launch, "key-tab-1"),
      launchJob(launch, "key-tab-2"),
    ])

    expect(createRun).toHaveBeenCalledTimes(1)
    expect(launches.flatMap((launched) => (launched.ok ? [] : [launched.error.code]))).toEqual([
      "run_active",
    ])
    expect(await countRuns()).toBe(1)
  })
})

describe("followUpRefusalOf", () => {
  it("allows the follow-up of the finished run of a company", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: RUN_1, job: "ENRICH_COMPANY", target })
    vi.mocked(getRun).mockResolvedValueOnce(ok(agentOsRun({ id: RUN_1, status: "done" })))

    const refusal = await followUpRefusalOf({ job: "ENRICH_COMPANY", target })

    expect(refusal).toBeNull()
  })

  it("refuses a follow-up while a run of the record is active, whatever its job", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: RUN_1, job: "ENRICH_COMPANY", target })
    await recordJobRun({ runId: RUN_2, job: "PREFILL_LEGAL_ENTITY", target })
    vi.mocked(getRun).mockResolvedValueOnce(running(RUN_2))

    const refusal = await followUpRefusalOf({ job: "ENRICH_COMPANY", target })

    expect(refusal).toEqual({ code: "run_active", job: "PREFILL_LEGAL_ENTITY" })
    expect(getRun).toHaveBeenCalledWith(RUN_2, undefined)
  })

  it("refuses the follow-up of a qualification once the lead opted out, without calling agent-os", async () => {
    const lead = await seedOptedOutLead()

    const refusal = await followUpRefusalOf({
      job: "QUALIFY_LEAD",
      target: { kind: "person", personId: idOf(lead) },
    })

    expect(refusal).toEqual({ code: "opted_out" })
    expect(getRun).not.toHaveBeenCalled()
  })

  it("refuses the follow-up of a prefill on the owner company", async () => {
    const target = await seedCompanyTarget({ types: ["MA_SOCIETE"] })

    const refusal = await followUpRefusalOf({ job: "PREFILL_LEGAL_ENTITY", target })

    expect(refusal).toEqual({ code: "own_company" })
  })

  it("does not guard the follow-up of an addition tied to no record", async () => {
    await recordJobRun({ runId: RUN_1, job: "ADD_LEAD", target: PAGE_TARGET })
    vi.mocked(getRun).mockResolvedValue(running(RUN_1))

    const refusal = await followUpRefusalOf({ job: "ADD_LEAD", target: PAGE_TARGET })

    expect(refusal).toBeNull()
    expect(getRun).not.toHaveBeenCalled()
  })
})
