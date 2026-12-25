import { beforeEach, describe, expect, it, vi } from "vitest"

import { recordJobRun } from "@/server/crm/job-runs"
import { installFakeAgentOs } from "@/testing/agent-os"
import { RUN_1, RUN_2, RUN_3, runOut, sessionRun } from "@/testing/agent-os-fixtures"
import {
  resetDatabase,
  seedCompanyTarget,
  seedDevAudit,
  seedDevCard,
  seedDevCardRun,
  seedDevProject,
  seedDevSpecSession,
  seedDoneDevAudit,
} from "@/testing/prisma"

import { findActiveRuns } from "./active-runs"

// `DATABASE_URL` reste lue par le client Prisma de `@/lib/prisma` : l'env remplacé la porte aussi
const config = vi.hoisted(() => ({
  AGENT_OS_URL: "",
  AGENT_OS_SERVICE_TOKEN: "",
  DATABASE_URL: process.env["DATABASE_URL"],
}))
vi.mock("@/env", () => ({ env: config }))
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }))

const fake = installFakeAgentOs(config)

beforeEach(async () => {
  await resetDatabase(["DevProject", "Company", "CrmJobRun"])
  fake.reply("GET", "/runs", { status: 200, body: { items: [], next_before: null } })
})

describe("findActiveRuns, on audits", () => {
  it("lists a failed audit until a newer one finishes on its project", async () => {
    const projectId = await seedDevProject({ repo: "acme/agent-veille" })
    const failed = await seedDevAudit({
      projectId,
      status: "FAILED",
      runCreatedAt: new Date("2027-01-04T09:00:00Z"),
    })

    const before = await findActiveRuns(new Date())
    await seedDoneDevAudit({ projectId, runCreatedAt: new Date("2027-01-05T09:00:00Z") })
    const after = await findActiveRuns(new Date())

    expect(before).toMatchObject({
      ok: true,
      value: [{ type: "AUDIT", status: "failed", audit: { id: failed, projectId } }],
    })
    expect(after).toEqual({ ok: true, value: [] })
  })
})

describe("findActiveRuns, on spec sessions", () => {
  it("lists the unsettled sessions under what they produce", async () => {
    const projectId = await seedDevProject({ repo: "acme/agent-veille" })
    const failed = await seedDevSpecSession({ projectId, runId: RUN_1, status: "FAILED" })
    await seedDevSpecSession({ projectId, runId: RUN_2, status: "DONE", feature: "Collecte" })
    await seedDevSpecSession({ projectId, runId: RUN_3, abandonedAt: new Date(), feature: "Envoi" })
    fake.reply("GET", `/runs/${RUN_1}`, { status: 200, body: sessionRun({ status: "failed" }) })

    const runs = await findActiveRuns(new Date())

    expect(runs).toEqual({
      ok: true,
      value: [
        {
          kind: "dev",
          type: "SPEC_SESSION",
          runId: RUN_1,
          status: "failed",
          createdAt: new Date("2027-01-04T09:00:00Z"),
          session: {
            id: failed,
            type: "DECOUPAGE",
            title: "Alertes",
            projectName: "Agent de veille",
          },
          progress: null,
        },
      ],
    })
  })
})

describe("findActiveRuns, on a replaced spec session", () => {
  const quickSpec = { type: "SPEC_RAPIDE", slug: "alerte-en-double" } as const

  it.each([
    ["on the same feature", {}, {}],
    [
      "under the same slug, whatever its title",
      { ...quickSpec, title: "Alerte en double" },
      { ...quickSpec, title: "Alerte en double !" },
    ],
  ])("drops a failed session once a newer one finishes %s", async (_case, older, newer) => {
    const projectId = await seedDevProject({ repo: "acme/agent-veille" })
    await seedDevSpecSession({ projectId, runId: RUN_1, status: "FAILED", ...older })
    await seedDevSpecSession({
      projectId,
      runId: RUN_2,
      status: "DONE",
      runCreatedAt: new Date("2027-01-05T09:00:00Z"),
      ...newer,
    })
    fake.reply("GET", `/runs/${RUN_1}`, { status: 200, body: sessionRun({ status: "failed" }) })

    const runs = await findActiveRuns(new Date())

    expect(runs).toEqual({ ok: true, value: [] })
  })
})

describe("findActiveRuns, on findings that cannot be read", () => {
  it("still lists the jobs and the dev runs", async () => {
    const repo = "acme/agent-veille"
    const projectId = await seedDevProject({ repo })
    const cardId = await seedDevCard({ projectId, status: "EN_COURS" })
    await seedDevCardRun({ cardId, runId: RUN_2 })
    await seedDevAudit({ projectId, runId: RUN_3 })
    await recordJobRun({ runId: RUN_1, job: "ENRICH_COMPANY", target: await seedCompanyTarget() })
    fake.reset()
    fake.reply("GET", `/runs/${RUN_1}`, { status: 200, body: runOut({ id: RUN_1 }) })
    fake.reply("GET", "/runs", {
      status: 200,
      body: {
        items: [
          runOut({
            id: RUN_2,
            worker: "dev",
            card_id: cardId,
            request: { type: "implementation", repo, feature_slug: "alertes", subproject: "01" },
          }),
          runOut({ id: RUN_3, worker: "dev", status: "done", request: { type: "audit", repo } }),
        ],
        next_before: null,
      },
    })
    fake.reply("GET", `/runs/${RUN_3}/findings`, { drop: true })

    const runs = await findActiveRuns(new Date())

    expect(runs).toMatchObject({
      ok: true,
      value: [
        { kind: "job", runId: RUN_1 },
        { kind: "dev", type: "IMPLEMENTATION", runId: RUN_2 },
        { kind: "dev", type: "AUDIT", runId: RUN_3, status: "running" },
      ],
    })
  })
})
