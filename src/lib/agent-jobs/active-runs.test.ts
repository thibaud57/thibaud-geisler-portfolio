import { describe, expect, it } from "vitest"

import type { RunStatus } from "@/generated/agent-os"
import type { CrmJob } from "@/generated/prisma/client"
import { activeAuditRun, activeDevRun, activeSessionRun } from "@/testing/active-runs"

import {
  activeRunCount,
  glyphStatus,
  latestPerJobTarget,
  panelAuditRuns,
  panelRuns,
  panelSessions,
  relaunchOf,
  signatureOf,
  type ActiveCardRun,
  type ActiveRun,
  type PanelSession,
  type RunTargetRef,
} from "./active-runs"

const companyA = (): RunTargetRef => ({ kind: "company", id: "c-acme" })
const companyB = (): RunTargetRef => ({ kind: "company", id: "c-globex" })

function run(
  runId: string,
  status: RunStatus,
  createdAt: string,
  overrides: Partial<Extract<ActiveRun, { kind: "job" }>> = {},
): ActiveRun {
  return {
    kind: "job",
    runId,
    job: "ENRICH_COMPANY",
    status,
    createdAt: new Date(createdAt),
    target: companyA(),
    targetLabel: "Acme",
    ...overrides,
  }
}

function devRun(
  runId: string,
  status: RunStatus,
  createdAt: string,
  progress: ActiveCardRun["progress"] = null,
): ActiveCardRun {
  return activeDevRun({ runId, status, createdAt: new Date(createdAt), progress })
}

function row(runId: string, job: CrmJob, target: RunTargetRef, createdAt: string) {
  return { runId, job, target, createdAt: new Date(createdAt) }
}

describe("latestPerJobTarget", () => {
  it("keeps the most recent run of each job on each target", () => {
    const rows = [
      row("r-old", "ENRICH_COMPANY", companyA(), "2026-12-01T09:00:00Z"),
      row("r-new", "ENRICH_COMPANY", companyA(), "2026-12-02T09:00:00Z"),
      row("r-legal", "PREFILL_LEGAL_ENTITY", companyA(), "2026-12-01T10:00:00Z"),
      row("r-other", "ENRICH_COMPANY", companyB(), "2026-11-30T09:00:00Z"),
      row("r-page-old", "DAILY_REVIEW", { kind: "page" }, "2026-12-01T08:00:00Z"),
      row("r-page-new", "DAILY_REVIEW", { kind: "page" }, "2026-12-02T08:00:00Z"),
    ]

    const latest = latestPerJobTarget(rows)

    expect(latest.map((entry) => entry.runId).sort()).toEqual([
      "r-legal",
      "r-new",
      "r-other",
      "r-page-new",
    ])
  })

  it("keeps the latest run per job and per mission", () => {
    const missionA: RunTargetRef = { kind: "mission", id: "m-acme" }
    const missionB: RunTargetRef = { kind: "mission", id: "m-globex" }
    const rows = [
      row("review-old", "MISSION_DAILY_REVIEW", missionA, "2026-12-01T09:00:00Z"),
      row("review-new", "MISSION_DAILY_REVIEW", missionA, "2026-12-02T09:00:00Z"),
      row("review-other", "MISSION_DAILY_REVIEW", missionB, "2026-12-01T09:00:00Z"),
      row("wrap", "MISSION_DAILY_WRAP", missionA, "2026-12-01T18:00:00Z"),
    ]

    const latest = latestPerJobTarget(rows)

    expect(latest.map((entry) => entry.runId).sort()).toEqual([
      "review-new",
      "review-other",
      "wrap",
    ])
  })
})

describe("panelRuns", () => {
  it("puts the run waiting for an answer first, then running, then queued, most recent first", () => {
    const runs = [
      run("queued", "queued", "2026-12-02T10:00:00Z"),
      run("running-old", "running", "2026-12-02T08:00:00Z"),
      run("running-new", "running", "2026-12-02T09:00:00Z"),
      run("waiting", "waiting", "2026-12-02T07:00:00Z"),
    ]

    const { active } = panelRuns(runs)

    expect(active.map((entry) => entry.runId)).toEqual([
      "waiting",
      "running-new",
      "running-old",
      "queued",
    ])
  })

  it("ranks a waiting dev run before a running job", () => {
    const runs = [
      run("job", "running", "2026-12-02T10:00:00Z"),
      devRun("dev", "waiting", "2026-12-02T07:00:00Z"),
    ]

    const { active } = panelRuns(runs)

    expect(active.map((entry) => entry.runId)).toEqual(["dev", "job"])
  })

  it("lists failed and interrupted runs apart, most recent first, and drops finished ones", () => {
    const runs = [
      run("done", "done", "2026-12-02T10:00:00Z"),
      run("failed", "failed", "2026-12-02T08:00:00Z"),
      run("interrupted", "interrupted", "2026-12-02T09:00:00Z"),
      run("running", "running", "2026-12-02T07:00:00Z"),
    ]

    const { active, failed } = panelRuns(runs)

    expect(active.map((entry) => entry.runId)).toEqual(["running"])
    expect(failed.map((entry) => entry.runId)).toEqual(["interrupted", "failed"])
  })

  it("leaves out failures that cannot be relaunched", () => {
    const runs = [
      run("enrich", "failed", "2026-12-02T08:00:00Z"),
      devRun("dev", "interrupted", "2026-12-02T07:00:00Z"),
      run("addition", "failed", "2026-12-02T09:00:00Z", {
        job: "ADD_LEAD",
        target: { kind: "addition", runId: "addition" },
      }),
      run("weekly", "failed", "2026-12-02T10:00:00Z", {
        job: "WEEKLY_REVIEW",
        target: { kind: "page" },
      }),
    ]

    const { failed } = panelRuns(runs)

    expect(failed.map((entry) => entry.runId)).toEqual(["enrich", "dev"])
  })
})

describe("activeRunCount", () => {
  it("counts only queued, running and waiting runs", () => {
    const runs = [
      run("a", "queued", "2026-12-02T10:00:00Z"),
      run("b", "running", "2026-12-02T10:00:00Z"),
      run("c", "waiting", "2026-12-02T10:00:00Z"),
      run("d", "done", "2026-12-02T10:00:00Z"),
      run("e", "failed", "2026-12-02T10:00:00Z"),
      run("f", "interrupted", "2026-12-02T10:00:00Z"),
    ]

    const count = activeRunCount(runs)

    expect(count).toBe(3)
  })
})

describe("signatureOf", () => {
  const advancing = (done: number, running = 0) => [
    run("job", "running", "2026-12-02T10:00:00Z"),
    devRun("dev", "running", "2026-12-02T09:00:00Z", { done, running, total: 5 }),
  ]

  it("changes the signature when tasks advance", () => {
    const before = signatureOf(advancing(2))

    const after = signatureOf(advancing(3))

    expect(after).not.toBe(before)
  })

  it("changes the signature when a task starts", () => {
    const before = signatureOf(advancing(0))

    const after = signatureOf(advancing(0, 1))

    expect(after).not.toBe(before)
  })

  it.each([
    { change: "arrives", from: null, to: "OPEN" },
    { change: "is merged", from: "OPEN", to: "MERGED" },
  ] as const)("changes the signature when a pull request $change", ({ from, to }) => {
    const { card, ...rest } = devRun("dev", "failed", "2026-12-02T09:00:00Z")
    const url = "https://github.com/acme/agent-veille/pull/148"
    const withPullRequest = (state: "OPEN" | "MERGED" | null) =>
      signatureOf([
        { ...rest, card: { ...card, pullRequest: state && { number: 148, url, state } } },
      ])

    const before = withPullRequest(from)
    const after = withPullRequest(to)

    expect(after).not.toBe(before)
  })

  it("changes the signature when a spec session, which has no card, changes state", () => {
    const before = signatureOf([activeSessionRun({ status: "running" })])

    const after = signatureOf([activeSessionRun({ status: "waiting" })])

    expect(after).not.toBe(before)
  })

  it("keeps the signature of the same runs read in another order", () => {
    const before = signatureOf(advancing(2))

    const after = signatureOf(advancing(2).toReversed())

    expect(after).toBe(before)
  })
})

describe("latestPerJobTarget with unattached additions", () => {
  it("keeps every lead addition that has no record yet", () => {
    const rows = [
      row("add-1", "ADD_LEAD", { kind: "addition", runId: "add-1" }, "2026-12-02T09:00:00Z"),
      row("add-2", "ADD_LEAD", { kind: "addition", runId: "add-2" }, "2026-12-02T10:00:00Z"),
    ]

    const latest = latestPerJobTarget(rows)

    expect(latest).toHaveLength(2)
  })
})

describe("panelAuditRuns", () => {
  const audit = (runId: string, status: RunStatus, hour: number, projectId?: string) =>
    activeAuditRun({ runId, status, createdAt: new Date(Date.UTC(2027, 0, 4, hour)) }, projectId)
  const listed = (audits: ReturnType<typeof audit>[]) =>
    panelAuditRuns(audits)
      .map(({ runId }) => runId)
      .sort()

  it("drops a failed audit once a newer one exists on the project", () => {
    const audits = [
      audit("superseded", "failed", 8),
      audit("newer", "done", 9),
      audit("latest", "interrupted", 8, "project-2"),
    ]

    const runIds = listed(audits)

    expect(runIds).toEqual(["latest"])
  })

  it("keeps a failed audit that only the other kind of audit followed", () => {
    const site = activeAuditRun(
      { runId: "site", status: "done", createdAt: new Date(Date.UTC(2027, 0, 4, 9)) },
      "project-1",
      "SITE",
    )

    const runIds = listed([audit("depot", "failed", 8), site])

    expect(runIds).toEqual(["depot"])
  })

  // Lancé hors de l'admin, un audit peut en doubler un autre.
  it("keeps every running audit of a project", () => {
    const audits = [audit("older", "running", 8), audit("newer", "queued", 9)]

    const runIds = listed(audits)

    expect(runIds).toEqual(["newer", "older"])
  })
})

describe("panelSessions", () => {
  const session = (
    runId: string,
    hour: number,
    overrides: Partial<PanelSession> = {},
  ): PanelSession & { runId: string } => ({
    runId,
    projectId: "project-1",
    type: "DECOUPAGE",
    document: null,
    feature: "Alertes",
    slug: null,
    status: "failed",
    createdAt: new Date(Date.UTC(2027, 0, 4, hour)),
    abandonedAt: null,
    ...overrides,
  })
  const listed = (sessions: ReturnType<typeof session>[]) =>
    panelSessions(sessions)
      .map(({ runId }) => runId)
      .sort()

  const design = { type: "DOCUMENT", document: "DESIGN" } as const
  const quickSpec = { type: "SPEC_RAPIDE", slug: "alerte-en-double" } as const

  it.each<[string, Partial<PanelSession>, Partial<PanelSession>]>([
    ["document", design, { ...design, feature: "Collecte" }],
    ["feature breakdown", {}, {}],
    ["quick spec slug", quickSpec, { ...quickSpec, feature: "Collecte" }],
  ])("drops a failed session once a newer one writes the same %s", (_case, older, newer) => {
    const sessions = [session("older", 8, older), session("newer", 9, newer)]

    const runIds = listed(sessions)

    expect(runIds).toEqual(["newer"])
  })

  it.each<[string, Partial<PanelSession>, Partial<PanelSession>]>([
    ["another document", design, { type: "DOCUMENT", document: "PRODUCTION" }],
    ["another feature", {}, { feature: "Collecte" }],
    ["another quick spec", quickSpec, { ...quickSpec, slug: "alerte-en-triple" }],
    ["another type of session", {}, design],
    ["another project", {}, { projectId: "project-2" }],
  ])("keeps a failed session that %s followed", (_case, older, newer) => {
    const sessions = [session("older", 8, older), session("newer", 9, newer)]

    const runIds = listed(sessions)

    expect(runIds).toEqual(["newer", "older"])
  })

  // Lancée hors de l'admin, une session peut en doubler une autre.
  it("keeps every working session of a target", () => {
    const sessions = [
      session("older", 8, { status: "running" }),
      session("newer", 9, { status: "queued" }),
    ]

    const runIds = listed(sessions)

    expect(runIds).toEqual(["newer", "older"])
  })

  it.each<[string, Partial<PanelSession>]>([
    ["finished", { status: "done" }],
    ["settled", { status: "running", abandonedAt: new Date(Date.UTC(2027, 0, 5)) }],
  ])("lists neither a %s session nor the failure it replaced", (_case, newer) => {
    const sessions = [session("older", 8), session("newer", 9, newer)]

    const runIds = listed(sessions)

    expect(runIds).toEqual([])
  })
})

describe("relaunchOf", () => {
  it.each([
    ["ENRICH_COMPANY", companyA(), { kind: "company", job: "ENRICH_COMPANY", companyId: "c-acme" }],
    [
      "PREFILL_LEGAL_ENTITY",
      companyA(),
      { kind: "company", job: "PREFILL_LEGAL_ENTITY", companyId: "c-acme" },
    ],
    ["QUALIFY_LEAD", { kind: "person", id: "p-jane" }, { kind: "lead", personId: "p-jane" }],
    ["DAILY_REVIEW", { kind: "page" }, { kind: "page", job: "DAILY_REVIEW" }],
    ["SOURCE_LEADS", { kind: "page" }, { kind: "page", job: "SOURCE_LEADS" }],
    ["WEEKLY_REVIEW", { kind: "page" }, null],
    ["ADD_LEAD", { kind: "addition", runId: "add-1" }, null],
  ] as const)("relaunches %s on %o as %o", (job, target, expected) => {
    const relaunch = relaunchOf({ job, target })

    expect(relaunch).toEqual(expected)
  })

  it.each(["MISSION_DAILY_REVIEW", "MISSION_DAILY_WRAP"] as const)(
    "relaunches a failed daily review or wrap on the same mission (%s)",
    (job) => {
      const relaunch = relaunchOf({ job, target: { kind: "mission", id: "opportunity-1" } })

      expect(relaunch).toEqual({ kind: "mission", job, opportunityId: "opportunity-1" })
    },
  )

  it("never relaunches a failed weekly report", () => {
    const relaunch = relaunchOf({
      job: "MISSION_CRA",
      target: { kind: "mission", id: "opportunity-1" },
    })

    expect(relaunch).toBeNull()
  })
})

describe("glyphStatus", () => {
  it.each([
    ["queued", "queued"],
    ["running", "running"],
    ["waiting", "waiting"],
    ["failed", "failed"],
    ["interrupted", "interrupted"],
    ["done", null],
    [null, null],
  ] as const)("shows %s as %s", (status, expected) => {
    const glyph = glyphStatus(status)

    expect(glyph).toBe(expected)
  })
})
