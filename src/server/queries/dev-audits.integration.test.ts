import { beforeEach, describe, expect, it } from "vitest"

import type { DevProjectId } from "@/lib/ids"
import {
  resetDatabase,
  seedDevAudit,
  seedDoneDevAudit,
  seedDevCard,
  seedDevFinding,
  seedDevProject,
} from "@/testing/prisma"

import { findDevAudit, findDevAuditLists } from "./dev-audits"

let projectId: DevProjectId

beforeEach(async () => {
  await resetDatabase(["DevProject"])
  projectId = await seedDevProject({ repo: "acme/agent-veille" })
})

const at = (day: number) => new Date(Date.UTC(2027, 0, day, 9))

const doneAudit = (day: number) => seedDoneDevAudit({ projectId, runCreatedAt: at(day) })

// Un audit remplacé, le dernier terminé, puis un échec qui ne le remplace pas.
async function seedTwoAudits() {
  const older = await doneAudit(4)
  const latest = await doneAudit(5)
  const failed = await seedDevAudit({ projectId, status: "FAILED", runCreatedAt: at(6) })

  const open = await seedDevCard({ projectId })
  const done = await seedDevCard({ projectId, status: "FAIT" })
  const finding = (auditId: string, title: string, data: object = {}) =>
    seedDevFinding({ auditId, title, ...data })
  await finding(older, "Carte ouverte", { severity: "HAUTE", cardId: open })
  await finding(older, "Remplacé", { severity: "CRITIQUE", position: 1 })
  await finding(latest, "Moyen", { severity: "MOYENNE" })
  await finding(latest, "Critique", { severity: "CRITIQUE", position: 1 })
  await finding(latest, "Accepté", { severity: "CRITIQUE", state: "ACCEPTE", position: 2 })
  await finding(latest, "Fait", { severity: "BASSE", cardId: done, position: 3 })

  return { older, latest, failed }
}

describe("findDevAuditLists", () => {
  it("lists what is left to treat, latest audit first then by severity", async () => {
    await seedTwoAudits()

    const { findings } = await findDevAuditLists()

    expect(findings.map(({ title, shownState }) => [title, shownState])).toEqual([
      ["Critique", "OUVERT"],
      ["Accepté", "ACCEPTE"],
      ["Moyen", "OUVERT"],
      ["Fait", "CORRIGE"],
      ["Carte ouverte", "CARTE_CREEE"],
    ])
  })

  it("counts the open findings left to treat and the critical ones among them", async () => {
    await seedTwoAudits()
    await seedDevAudit({
      projectId: await seedDevProject({ name: "Site vitrine", repo: "acme/site-vitrine" }),
      status: "QUEUED",
      runCreatedAt: at(7),
    })
    await seedDevProject({ name: "Sans dépôt", repo: null })

    const { indicators } = await findDevAuditLists()

    expect(indicators).toEqual({
      open: 3,
      critical: 1,
      last: { at: at(7), kind: "DEPOT", projectName: "Site vitrine" },
      running: 1,
      projects: 2,
    })
  })

  it("has no last audit before the first one", async () => {
    const { indicators } = await findDevAuditLists()

    expect(indicators).toEqual({ open: 0, critical: 0, last: null, running: 0, projects: 1 })
  })

  it("gives each audit its findings, its open ones and its highest severity", async () => {
    const { older, latest, failed } = await seedTwoAudits()

    const { audits } = await findDevAuditLists()

    expect(audits).toMatchObject([
      { id: failed, findingCount: 0, openCount: 0, topSeverity: null },
      {
        id: latest,
        findingCount: 4,
        openCount: 2,
        topSeverity: { severity: "CRITIQUE", count: 2 },
      },
      { id: older, findingCount: 2, openCount: 1, topSeverity: { severity: "CRITIQUE", count: 1 } },
    ])
  })

  it("gives a running audit the task list read for its run", async () => {
    await seedDevAudit({ projectId, status: "RUNNING", runId: "run-veille", runCreatedAt: at(7) })
    const tasks = [{ label: "Lire le dépôt", state: "running", durationMs: null }] as const

    const { audits } = await findDevAuditLists(new Map([["run-veille", tasks]]))

    expect(audits.map((audit) => audit.tasks)).toEqual([tasks])
  })
})

describe("findDevAudit", () => {
  it("keeps all the findings of a superseded audit, the most severe first", async () => {
    const { older } = await seedTwoAudits()

    const audit = await findDevAudit(older)

    expect(audit?.findings.map(({ title }) => title)).toEqual(["Remplacé", "Carte ouverte"])
  })
})
