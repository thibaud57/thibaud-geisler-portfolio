import { describe, expect, it, vi } from "vitest"

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }))

vi.mock("@/lib/logger", () => ({ logger: { warn } }))
vi.mock("@/server/agent-os/client", () => ({ getRun: vi.fn() }))
vi.mock("@/server/crm/job-runs", () => ({ latestRunsByTarget: vi.fn(), latestRunIdOf: vi.fn() }))

import { runRetentionCutoff } from "@/lib/agent-jobs/jobs"
import { getRun } from "@/server/agent-os/client"
import { latestRunIdOf, latestRunsByTarget } from "@/server/crm/job-runs"
import { ok } from "@/server/result"
import { agentOsRun, runNotFound, unreachable } from "@/testing/agent-os-fixtures"

import { findCandidateRuns, findCompanyLastRuns, findLastRun, findLeadLastRuns } from "./job-runs"

const NOW = new Date("2026-11-30T12:00:00Z")

describe("findCompanyLastRuns", () => {
  it("leaves out a run purged by agent-os without logging it", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([
        ["company-a", { runId: "run-a", job: "ENRICH_COMPANY", personId: null }],
        ["company-b", { runId: "run-b", job: "PREFILL_LEGAL_ENTITY", personId: null }],
      ]),
    )
    vi.mocked(getRun).mockImplementation((runId) =>
      Promise.resolve(
        runId === "run-a" ? ok(agentOsRun({ id: "run-a", status: "running" })) : runNotFound(),
      ),
    )

    const lastRuns = await findCompanyLastRuns(NOW)

    expect(lastRuns).toEqual({
      "company-a": { runId: "run-a", status: "running", job: "ENRICH_COMPANY" },
    })
    expect(warn).not.toHaveBeenCalled()
  })

  it("reads only the runs younger than the retention cutoff", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(new Map())

    await findCompanyLastRuns(NOW)

    expect(latestRunsByTarget).toHaveBeenCalledWith("company", runRetentionCutoff(NOW))
  })

  it("returns an empty object and logs a single warning when agent-os is unreachable", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([
        ["company-a", { runId: "run-a", job: "ENRICH_COMPANY", personId: null }],
        ["company-b", { runId: "run-b", job: "ENRICH_COMPANY", personId: null }],
      ]),
    )
    vi.mocked(getRun).mockResolvedValue(unreachable())

    const lastRuns = await findCompanyLastRuns(NOW)

    expect(lastRuns).toEqual({})
    expect(warn).toHaveBeenCalledExactlyOnceWith({
      event: "agent_job:last_runs_unavailable",
      target: "company",
      failed: 2,
      total: 2,
    })
  })
})

describe("findLeadLastRuns", () => {
  it("returns the job of each run, keyed by person id", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([
        ["person-a", { runId: "run-a", job: "QUALIFY_LEAD", personId: null }],
        ["person-b", { runId: "run-b", job: "ADD_LEAD", personId: null }],
      ]),
    )
    vi.mocked(getRun).mockImplementation((runId) =>
      Promise.resolve(ok(agentOsRun({ id: runId, status: "done" }))),
    )

    const lastRuns = await findLeadLastRuns(NOW)

    expect(latestRunsByTarget).toHaveBeenCalledWith("person", runRetentionCutoff(NOW))
    expect(lastRuns).toEqual({
      "person-a": { runId: "run-a", status: "done", job: "QUALIFY_LEAD" },
      "person-b": { runId: "run-b", status: "done", job: "ADD_LEAD" },
    })
  })
})

describe("findLastRun", () => {
  it("returns null when the job has no run for the target", async () => {
    vi.mocked(latestRunIdOf).mockResolvedValueOnce(null)

    const lastRun = await findLastRun("SOURCE_LEADS", { kind: "page" })

    expect(lastRun).toBeNull()
    expect(getRun).not.toHaveBeenCalled()
  })

  it("returns the state of the latest run of the job", async () => {
    vi.mocked(latestRunIdOf).mockResolvedValueOnce("run-1")
    vi.mocked(getRun).mockResolvedValueOnce(ok(agentOsRun({ id: "run-1", status: "running" })))

    const lastRun = await findLastRun("SOURCE_LEADS", { kind: "page" })

    expect(lastRun).toEqual({ runId: "run-1", status: "running", job: "SOURCE_LEADS" })
  })

  it("returns null and logs a warning when agent-os is unreachable", async () => {
    vi.mocked(latestRunIdOf).mockResolvedValueOnce("run-1")
    vi.mocked(getRun).mockResolvedValueOnce(unreachable())

    const lastRun = await findLastRun("SOURCE_LEADS", { kind: "page" })

    expect(lastRun).toBeNull()
    expect(warn).toHaveBeenCalledExactlyOnceWith({
      event: "agent_job:last_runs_unavailable",
      target: "page",
      failed: 1,
      total: 1,
    })
  })
})

describe("findCandidateRuns", () => {
  it("reads only the runs younger than the retention cutoff", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(new Map())

    await findCandidateRuns(NOW)

    expect(latestRunsByTarget).toHaveBeenCalledWith("candidate", runRetentionCutoff(NOW))
  })

  it("marks the runs agent-os cannot read as unknown", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD", personId: null }]]),
    )
    vi.mocked(getRun).mockResolvedValueOnce(unreachable())

    const runs = await findCandidateRuns(NOW)

    expect(runs).toEqual({ "cd-1": { kind: "unknown" } })
  })

  it("leaves out a run purged by agent-os", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD", personId: null }]]),
    )
    vi.mocked(getRun).mockResolvedValueOnce(runNotFound())

    const runs = await findCandidateRuns(NOW)

    expect(runs).toEqual({})
  })

  it("counts a run attached to its lead as done, without reading it", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD", personId: "person-1" }]]),
    )

    const runs = await findCandidateRuns(NOW)

    expect(runs).toEqual({
      "cd-1": {
        kind: "run",
        run: { runId: "run-1", status: "done", job: "ADD_LEAD" },
        target: null,
      },
    })
    expect(getRun).not.toHaveBeenCalled()
  })

  it("returns the state of a readable run", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD", personId: null }]]),
    )
    vi.mocked(getRun).mockResolvedValueOnce(
      ok(
        agentOsRun({
          id: "run-1",
          status: "failed",
          request: { type: "add_lead", name: "Jane Roe", company: "Vandelay" },
        }),
      ),
    )

    const runs = await findCandidateRuns(NOW)

    expect(runs).toEqual({
      "cd-1": {
        kind: "run",
        run: { runId: "run-1", status: "failed", job: "ADD_LEAD" },
        target: "Jane Roe · Vandelay",
      },
    })
  })
})
