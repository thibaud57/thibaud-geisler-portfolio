import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/server/agent-os/client", async (original) => ({
  ...(await original<typeof import("@/server/agent-os/client")>()),
  getRun: vi.fn(),
}))

import { getRun } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import { agentOsRun, unreachable } from "@/testing/agent-os-fixtures"
import {
  idOf,
  PAGE_TARGET,
  prisma,
  resetDatabase,
  seedCandidateTarget,
  seedCompanyTarget,
  seedMissionTarget,
  seedPerson,
  seedPersonTarget,
} from "@/testing/prisma"

import {
  attachPersonToRun,
  jobRunOf,
  latestRunIdOf,
  latestRunOf,
  latestRunOfTarget,
  latestRunsByTarget,
  recordFinalStatus,
  recordJobRun,
  settleAddLeadRuns,
} from "./job-runs"

const NOW = new Date("2026-11-30T12:00:00Z")

const addedLead = (id: string) =>
  agentOsRun({
    id: "run-1",
    status: "done",
    entities: [{ entity: "lead", id, action: "created" }],
  })

beforeEach(async () => {
  await resetDatabase([
    "Company",
    "CrmJobRun",
    "Lead",
    "Opportunity",
    "Person",
    "SourcingCandidate",
  ])
})

describe("recordJobRun", () => {
  it("records a run id once when it is recorded twice", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    expect(await prisma.crmJobRun.count({ where: { runId: "run-1" } })).toBe(1)
  })
})

describe("latestRunIdOf", () => {
  it("returns the most recent run of a company for a job", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    await recordJobRun({ runId: "run-2", job: "ENRICH_COMPANY", target })

    const latest = await latestRunIdOf("ENRICH_COMPANY", target)

    expect(latest).toBe("run-2")
  })

  it("ignores the runs of another job", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    await recordJobRun({ runId: "run-2", job: "QUALIFY_LEAD", target })

    const latest = await latestRunIdOf("ENRICH_COMPANY", target)

    expect(latest).toBe("run-1")
  })

  it("returns the most recent run of a person", async () => {
    const target = await seedPersonTarget()
    await recordJobRun({ runId: "run-1", job: "QUALIFY_LEAD", target })
    await recordJobRun({ runId: "run-2", job: "QUALIFY_LEAD", target })

    const latest = await latestRunIdOf("QUALIFY_LEAD", target)

    expect(latest).toBe("run-2")
  })

  it("returns the most recent run of a job tied to no record", async () => {
    await recordJobRun({ runId: "run-1", job: "DAILY_REVIEW", target: { kind: "page" } })
    await recordJobRun({ runId: "run-2", job: "DAILY_REVIEW", target: { kind: "page" } })

    const latest = await latestRunIdOf("DAILY_REVIEW", { kind: "page" })

    expect(latest).toBe("run-2")
  })

  it("returns null when the record has no run for the job", async () => {
    const target = await seedCompanyTarget()

    const latest = await latestRunIdOf("ENRICH_COMPANY", target)

    expect(latest).toBeNull()
  })
})

describe("latestRunOfTarget", () => {
  it("returns the latest run of a company whatever its job", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    await recordJobRun({ runId: "run-2", job: "PREFILL_LEGAL_ENTITY", target })

    const latest = await latestRunOfTarget(target)

    expect(latest).toEqual({ runId: "run-2", job: "PREFILL_LEGAL_ENTITY" })
  })

  it("returns the latest run of a candidate", async () => {
    const target = await seedCandidateTarget()
    await recordJobRun({ runId: "run-1", job: "QUALIFY_LEAD", target })
    await recordJobRun({ runId: "run-2", job: "QUALIFY_LEAD", target })

    const latest = await latestRunOfTarget(target)

    expect(latest).toEqual({ runId: "run-2", job: "QUALIFY_LEAD" })
  })

  it("reads back a mission target from a recorded run", async () => {
    const target = await seedMissionTarget()
    await recordJobRun({ runId: "run-1", job: "MISSION_DAILY_REVIEW", target })

    const stored = await jobRunOf("run-1")
    const latest = await latestRunOfTarget(target)

    expect(stored).toEqual({ job: "MISSION_DAILY_REVIEW", target })
    expect(latest).toEqual({ runId: "run-1", job: "MISSION_DAILY_REVIEW" })
  })

  it("returns null for a target without run", async () => {
    const target = await seedCandidateTarget()

    const latest = await latestRunOfTarget(target)

    expect(latest).toBeNull()
  })
})

describe("latestRunsByTarget", () => {
  it("returns one entry per candidate, the most recent run", async () => {
    const first = await seedCandidateTarget()
    const second = await seedCandidateTarget({ sourceUrl: "https://jobs.example.com/offres/456" })
    await recordJobRun({ runId: "first-1", job: "QUALIFY_LEAD", target: first })
    await recordJobRun({ runId: "second-1", job: "QUALIFY_LEAD", target: second })
    await recordJobRun({ runId: "first-2", job: "ADD_LEAD", target: first })

    const latest = await latestRunsByTarget("candidate")

    expect(latest).toEqual(
      new Map([
        [
          first.candidateId,
          { runId: "first-2", job: "ADD_LEAD", personId: null, finalStatus: null },
        ],
        [
          second.candidateId,
          { runId: "second-1", job: "QUALIFY_LEAD", personId: null, finalStatus: null },
        ],
      ]),
    )
  })

  it("ignores a run older than the given date", async () => {
    const target = await seedCandidateTarget()
    await recordJobRun({ runId: "old", job: "QUALIFY_LEAD", target })
    await prisma.crmJobRun.update({
      where: { runId: "old" },
      data: { createdAt: new Date("2026-10-01T00:00:00Z") },
    })

    const latest = await latestRunsByTarget("candidate", new Date("2026-11-01T00:00:00Z"))

    expect(latest).toEqual(new Map())
  })

  it("keys the runs of the companies by company id", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    const latest = await latestRunsByTarget("company")

    expect(latest).toEqual(
      new Map([
        [
          target.companyId,
          { runId: "run-1", job: "ENRICH_COMPANY", personId: null, finalStatus: null },
        ],
      ]),
    )
  })
})

describe("recordFinalStatus", () => {
  it("stores the final status of a run", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    await recordFinalStatus("run-1", "DONE")

    expect(await latestRunOf("ENRICH_COMPANY", target)).toEqual({
      runId: "run-1",
      finalStatus: "DONE",
    })
  })

  it("keeps the final status already stored", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })
    await recordFinalStatus("run-1", "FAILED")

    await recordFinalStatus("run-1", "DONE")

    expect(await latestRunOf("ENRICH_COMPANY", target)).toEqual({
      runId: "run-1",
      finalStatus: "FAILED",
    })
  })
})

describe("attachPersonToRun", () => {
  it("leaves a run already tied to a person on its person", async () => {
    const first = await seedPerson()
    const second = await seedPerson({ name: "Jane Doe" })
    await recordJobRun({
      runId: "run-1",
      job: "QUALIFY_LEAD",
      target: { kind: "person", personId: idOf(first) },
    })

    await attachPersonToRun("run-1", idOf(second))

    expect(await jobRunOf("run-1")).toEqual({
      job: "QUALIFY_LEAD",
      target: { kind: "person", personId: idOf(first) },
    })
  })
})

describe("settleAddLeadRuns", () => {
  it("attaches the created lead to its addition once", async () => {
    const person = await seedPerson()
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: { kind: "page" } })
    vi.mocked(getRun).mockResolvedValue(ok(addedLead(person.id)))

    await settleAddLeadRuns(NOW)
    await settleAddLeadRuns(NOW)

    expect(await latestRunOfTarget({ kind: "person", personId: idOf(person) })).toEqual({
      runId: "run-1",
      job: "ADD_LEAD",
    })
    expect(getRun).toHaveBeenCalledTimes(1)
  })

  it("keeps a settled candidate addition as the latest run of both its lead and its candidate", async () => {
    const person = await seedPerson()
    const candidate = await seedCandidateTarget()
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: candidate })
    vi.mocked(getRun).mockResolvedValue(ok(addedLead(person.id)))

    await settleAddLeadRuns(NOW)

    const expected = { runId: "run-1", job: "ADD_LEAD" }
    const personTarget = { kind: "person", personId: idOf(person) } as const
    expect(await latestRunOfTarget(personTarget)).toEqual(expected)
    expect(await latestRunOfTarget(candidate)).toEqual(expected)
    expect(await latestRunIdOf("ADD_LEAD", personTarget)).toBe("run-1")
    expect(await latestRunIdOf("ADD_LEAD", candidate)).toBe("run-1")
    const attached = { ...expected, personId: idOf(person), finalStatus: "DONE" }
    expect(await latestRunsByTarget("person")).toEqual(new Map([[idOf(person), attached]]))
    expect(await latestRunsByTarget("candidate")).toEqual(
      new Map([[candidate.candidateId, attached]]),
    )
  })

  it("stores the final status of a finished addition and reads it no more", async () => {
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: { kind: "page" } })
    vi.mocked(getRun).mockResolvedValue(ok(agentOsRun({ id: "run-1", status: "failed" })))
    await settleAddLeadRuns(NOW)

    await settleAddLeadRuns(NOW)

    expect(await latestRunOf("ADD_LEAD", { kind: "page" })).toEqual({
      runId: "run-1",
      finalStatus: "FAILED",
    })
    expect(getRun).toHaveBeenCalledTimes(1)
  })

  it("reads again an addition still active", async () => {
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: { kind: "page" } })
    vi.mocked(getRun).mockResolvedValue(ok(agentOsRun({ id: "run-1", status: "running" })))
    await settleAddLeadRuns(NOW)

    await settleAddLeadRuns(NOW)

    expect(await latestRunOf("ADD_LEAD", { kind: "page" })).toEqual({
      runId: "run-1",
      finalStatus: null,
    })
    expect(getRun).toHaveBeenCalledTimes(2)
  })

  it("does not attach a failed addition", async () => {
    const person = await seedPerson()
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: { kind: "page" } })
    vi.mocked(getRun).mockResolvedValue(ok({ ...addedLead(person.id), status: "failed" }))

    await settleAddLeadRuns(NOW)

    expect(await jobRunOf("run-1")).toEqual({ job: "ADD_LEAD", target: { kind: "page" } })
  })

  it("does not attach a lead that no longer exists", async () => {
    const person = await seedPerson()
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: { kind: "page" } })
    vi.mocked(getRun).mockResolvedValue(ok(addedLead(person.id)))
    await prisma.person.delete({ where: { id: person.id } })

    await settleAddLeadRuns(NOW)

    expect(await jobRunOf("run-1")).toEqual({ job: "ADD_LEAD", target: { kind: "page" } })
  })

  it("leaves an addition untouched when agent-os is unreachable", async () => {
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: { kind: "page" } })
    vi.mocked(getRun).mockResolvedValue(unreachable())

    await settleAddLeadRuns(NOW)

    expect(await jobRunOf("run-1")).toEqual({ job: "ADD_LEAD", target: { kind: "page" } })
  })

  it("does not read an addition older than the retention of runs", async () => {
    await recordJobRun({ runId: "run-1", job: "ADD_LEAD", target: { kind: "page" } })
    await prisma.crmJobRun.update({
      where: { runId: "run-1" },
      data: { createdAt: new Date("2026-10-01T00:00:00Z") },
    })

    await settleAddLeadRuns(NOW)

    expect(getRun).not.toHaveBeenCalled()
  })
})

describe("jobRunOf", () => {
  it.each([
    ["a company", () => seedCompanyTarget()],
    ["a person", () => seedPersonTarget()],
    ["a candidate", () => seedCandidateTarget()],
    ["no record", () => Promise.resolve(PAGE_TARGET)],
  ])("returns the job and the target of a run tied to %s", async (_label, makeTarget) => {
    const target = await makeTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    const found = await jobRunOf("run-1")

    expect(found).toEqual({ job: "ENRICH_COMPANY", target })
  })

  it("returns null for an unknown run", async () => {
    const found = await jobRunOf("missing-run")

    expect(found).toBeNull()
  })
})

describe("candidate deletion", () => {
  it("deletes the runs of the candidate", async () => {
    const target = await seedCandidateTarget()
    await recordJobRun({ runId: "run-1", job: "QUALIFY_LEAD", target })

    await prisma.sourcingCandidate.delete({ where: { id: target.candidateId } })

    expect(await jobRunOf("run-1")).toBeNull()
  })
})

describe("company deletion", () => {
  it("deletes the runs of the company", async () => {
    const target = await seedCompanyTarget()
    await recordJobRun({ runId: "run-1", job: "ENRICH_COMPANY", target })

    await prisma.company.delete({ where: { id: target.companyId } })

    expect(await jobRunOf("run-1")).toBeNull()
  })
})
