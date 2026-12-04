import { describe, expect, it, vi } from "vitest"

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }))

vi.mock("@/lib/logger", () => ({ logger: { warn } }))
vi.mock("@/server/agent-os/client", () => ({ getRun: vi.fn() }))
vi.mock("@/server/crm/job-runs", () => ({
  latestRunsByTarget: vi.fn(),
  latestRunOf: vi.fn(),
  recordFinalStatus: vi.fn(),
}))

import { runRetentionCutoff } from "@/lib/agent-jobs/jobs"
import { getRun } from "@/server/agent-os/client"
import { latestRunOf, latestRunsByTarget, recordFinalStatus } from "@/server/crm/job-runs"
import { ok } from "@/server/result"
import { agentOsRun, runNotFound, unreachable } from "@/testing/agent-os-fixtures"

import { findCandidateRuns, findCompanyLastRuns, findLastRun, findLeadLastRuns } from "./job-runs"

const NOW = new Date("2026-11-30T12:00:00Z")

describe("findCompanyLastRuns", () => {
  it("leaves out a run purged by agent-os without logging it", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([
        ["company-a", { runId: "run-a", job: "ENRICH_COMPANY", personId: null, finalStatus: null }],
        [
          "company-b",
          { runId: "run-b", job: "PREFILL_LEGAL_ENTITY", personId: null, finalStatus: null },
        ],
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

  it("returns an empty object and logs a single warning when agent-os is unreachable", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([
        ["company-a", { runId: "run-a", job: "ENRICH_COMPANY", personId: null, finalStatus: null }],
        ["company-b", { runId: "run-b", job: "ENRICH_COMPANY", personId: null, finalStatus: null }],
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

describe("the final status of a run", () => {
  it("is the state of the run once stored, without reading agent-os", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([
        [
          "company-a",
          { runId: "run-a", job: "ENRICH_COMPANY", personId: null, finalStatus: "FAILED" },
        ],
      ]),
    )

    const lastRuns = await findCompanyLastRuns(NOW)

    expect(lastRuns).toEqual({
      "company-a": { runId: "run-a", status: "failed", job: "ENRICH_COMPANY" },
    })
    expect(getRun).not.toHaveBeenCalled()
  })

  it("is stored when a run is read finished, never for an active run", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([
        ["company-a", { runId: "run-a", job: "ENRICH_COMPANY", personId: null, finalStatus: null }],
        ["company-b", { runId: "run-b", job: "ENRICH_COMPANY", personId: null, finalStatus: null }],
      ]),
    )
    vi.mocked(getRun).mockImplementation((runId) =>
      Promise.resolve(
        ok(agentOsRun({ id: runId, status: runId === "run-a" ? "done" : "running" })),
      ),
    )

    await findCompanyLastRuns(NOW)

    expect(recordFinalStatus).toHaveBeenCalledExactlyOnceWith("run-a", "DONE")
  })

  it("is the state of the latest run of a job once stored, without reading agent-os", async () => {
    vi.mocked(latestRunOf).mockResolvedValueOnce({ runId: "run-1", finalStatus: "INTERRUPTED" })

    const lastRun = await findLastRun("SOURCE_LEADS", { kind: "page" })

    expect(lastRun).toEqual({ runId: "run-1", status: "interrupted", job: "SOURCE_LEADS" })
    expect(getRun).not.toHaveBeenCalled()
  })

  it("is stored when the latest run of a job is read finished", async () => {
    vi.mocked(latestRunOf).mockResolvedValueOnce({ runId: "run-1", finalStatus: null })
    vi.mocked(getRun).mockResolvedValueOnce(ok(agentOsRun({ id: "run-1", status: "done" })))

    await findLastRun("SOURCE_LEADS", { kind: "page" })

    expect(recordFinalStatus).toHaveBeenCalledExactlyOnceWith("run-1", "DONE")
  })
})

describe("findLeadLastRuns", () => {
  it("returns the job of each run, keyed by person id", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([
        ["person-a", { runId: "run-a", job: "QUALIFY_LEAD", personId: null, finalStatus: null }],
        ["person-b", { runId: "run-b", job: "ADD_LEAD", personId: null, finalStatus: null }],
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
    vi.mocked(latestRunOf).mockResolvedValueOnce(null)

    const lastRun = await findLastRun("SOURCE_LEADS", { kind: "page" })

    expect(lastRun).toBeNull()
    expect(getRun).not.toHaveBeenCalled()
  })

  it("returns the state of the latest run of the job", async () => {
    vi.mocked(latestRunOf).mockResolvedValueOnce({ runId: "run-1", finalStatus: null })
    vi.mocked(getRun).mockResolvedValueOnce(ok(agentOsRun({ id: "run-1", status: "running" })))

    const lastRun = await findLastRun("SOURCE_LEADS", { kind: "page" })

    expect(lastRun).toEqual({ runId: "run-1", status: "running", job: "SOURCE_LEADS" })
  })

  it("returns null and logs a warning when agent-os is unreachable", async () => {
    vi.mocked(latestRunOf).mockResolvedValueOnce({ runId: "run-1", finalStatus: null })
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

describe("the reads by target", () => {
  it.each([
    ["company", findCompanyLastRuns],
    ["candidate", findCandidateRuns],
  ] as const)("reads only the %s runs younger than the retention cutoff", async (target, read) => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(new Map())

    await read(NOW)

    expect(latestRunsByTarget).toHaveBeenCalledWith(target, runRetentionCutoff(NOW))
  })
})

describe("findCandidateRuns", () => {
  it.each([
    [
      "marks the runs agent-os cannot read as unknown",
      unreachable(),
      { "cd-1": { kind: "unknown" } },
    ],
    ["leaves out a run purged by agent-os", runNotFound(), {}],
  ])("%s", async (_label, read, expected) => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD", personId: null, finalStatus: null }]]),
    )
    vi.mocked(getRun).mockResolvedValueOnce(read)

    const runs = await findCandidateRuns(NOW)

    expect(runs).toEqual(expected)
  })

  it.each([
    ["attached to its lead", { personId: "person-1", finalStatus: null }],
    ["stored as done", { personId: null, finalStatus: "DONE" }],
  ] as const)("counts a run %s as done, without reading it", async (_label, state) => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD", ...state }]]),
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

  it.each([null, "FAILED"] as const)(
    "reads a run to resume for the target of its thread, final status %s",
    async (finalStatus) => {
      vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
        new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD", personId: null, finalStatus }]]),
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

      expect(runs).toMatchObject({ "cd-1": { kind: "run", target: "Jane Roe · Vandelay" } })
    },
  )

  it("returns the state of a readable run", async () => {
    vi.mocked(latestRunsByTarget).mockResolvedValueOnce(
      new Map([["cd-1", { runId: "run-1", job: "ADD_LEAD", personId: null, finalStatus: null }]]),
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
