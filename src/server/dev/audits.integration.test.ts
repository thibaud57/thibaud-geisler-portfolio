import { beforeEach, describe, expect, it, vi } from "vitest"

import type { FindingOut, RunOut } from "@/generated/agent-os/types.gen"
import { AUDIT_FINDINGS_LOST_REASON } from "@/lib/dev/audits"
import { devAuditIdSchema, type DevProjectId } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { createRun } from "@/server/agent-os/client"
import { BlockedAddressError, guardedLookup } from "@/server/company-logo/safe-fetch"
import { lockRow } from "@/server/record-version"
import { installFakeAgentOs } from "@/testing/agent-os"
import { AT, RUN_1, RUN_2, runOut } from "@/testing/agent-os-fixtures"
import {
  holdWrite,
  prisma,
  resetDatabase,
  seedDevAudit,
  seedDoneDevAudit,
  seedDevCard,
  seedDevFinding,
  seedDevProject,
  storedRecordVersion,
} from "@/testing/prisma"

import { createFindingCard, deleteAudit, deleteFinding, launchAudit, updateFinding } from "./audits"
import { deleteDevCard } from "./dev-cards"
import { findSyncedDevAudit, syncDevRuns } from "./dev-runs"

// `DATABASE_URL` reste lue par le client Prisma de `@/lib/prisma` : l'env remplacé la porte aussi
const config = vi.hoisted(() => ({
  AGENT_OS_URL: "",
  AGENT_OS_SERVICE_TOKEN: "",
  DATABASE_URL: process.env["DATABASE_URL"],
}))
vi.mock("@/env", () => ({ env: config }))
vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }))
// Le vrai appel, observable : un test glisse une lecture entre la réponse d'agent-os et l'écriture du lancement.
vi.mock("@/server/agent-os/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/agent-os/client")>()
  return { ...actual, createRun: vi.fn(actual.createRun) }
})

// Aucune vraie résolution DNS : toute adresse est publique, sauf quand un test la dit interne.
vi.mock("@/server/company-logo/safe-fetch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/company-logo/safe-fetch")>()
  return {
    ...actual,
    guardedLookup: vi.fn<typeof actual.guardedLookup>((_hostname, _options, callback) => {
      callback(null, "93.184.216.34", 4)
    }),
  }
})

const fake = installFakeAgentOs(config)

const REPO = "acme/agent-veille"
const SITE = "https://veille.example.com"

let projectId: DevProjectId

beforeEach(async () => {
  await resetDatabase(["DevProject", "DevIgnoredRun"])
  projectId = await seedDevProject({ repo: REPO })
})

const siteRequest = { type: "audit", repo: REPO, site: SITE } as const

const auditRun = (overrides: Partial<RunOut> = {}): RunOut =>
  runOut({
    id: RUN_1,
    worker: "dev",
    request: { type: "audit", repo: REPO },
    status: "running",
    ...overrides,
  })

const replyPage = (...items: RunOut[]) => {
  fake.reply("GET", "/runs", { status: 200, body: { items, next_before: null } })
}

const replyRun = (run: RunOut) => {
  fake.reply("GET", `/runs/${run.id}`, { status: 200, body: run })
}

const replyCreated = (run: RunOut) => {
  fake.reply("POST", "/runs", { status: 201, body: run })
}

const finding = (overrides: Partial<FindingOut> = {}): FindingOut => ({
  id: crypto.randomUUID(),
  severity: "high",
  category: "quality",
  title: "Flux lu sans délai d'expiration",
  path: "src/feed.ts",
  line: 42,
  page: null,
  detail: "Un flux qui ne répond pas bloque la collecte.",
  created_at: AT,
  ...overrides,
})

const threeFindings = [
  finding({ severity: "critical", category: "security", title: "Jeton écrit dans les logs" }),
  finding({ severity: "medium", category: "dependency", path: null, line: null }),
  finding({ severity: "low", category: "docs" }),
]

const replyFindings = (runId: string, findings: readonly FindingOut[] = threeFindings) => {
  fake.reply("GET", `/runs/${runId}/findings`, { status: 200, body: findings })
}

const posts = () => fake.requests.filter(({ method }) => method === "POST")

const seedAudit = (data: Partial<Parameters<typeof seedDevAudit>[0]> = {}) =>
  seedDevAudit({ projectId, runId: RUN_1, ...data })

const seedDoneAudit = () => seedDoneDevAudit({ projectId, runId: RUN_1 })

const storedAudits = () =>
  prisma.devAudit.findMany({
    orderBy: { runCreatedAt: "asc" },
    include: { findings: { orderBy: { position: "asc" } } },
  })

const storedAudit = (runId: string = RUN_1) =>
  prisma.devAudit.findUniqueOrThrow({ where: { runId }, include: { findings: true } })

const storedFinding = (id: string) => prisma.devFinding.findUniqueOrThrow({ where: { id } })

describe("launchAudit", () => {
  it("records the run asked for the repository of the project", async () => {
    replyCreated(auditRun({ status: "queued" }))

    const result = await launchAudit(projectId, "DEPOT", "key-1")

    const audit = await storedAudit()
    expect(result).toEqual({ ok: true, value: { id: audit.id, runId: RUN_1 } })
    expect(audit).toMatchObject({ projectId, status: "QUEUED", runCreatedAt: new Date(AT) })
    expect(posts().map(({ body }) => body)).toEqual([
      { request: { type: "audit", repo: REPO }, idempotency_key: "key-1" },
    ])
  })

  it("refuses a second audit while one runs on the project", async () => {
    await seedAudit()
    replyRun(auditRun())

    const result = await launchAudit(projectId, "DEPOT", "key-1")

    expect(result).toEqual({ ok: false, error: { code: "audit_active" } })
    expect(posts()).toHaveLength(0)
  })

  it("launches when the last audit finished without being read", async () => {
    await seedAudit()
    replyRun(auditRun({ status: "done" }))
    replyCreated(auditRun({ id: RUN_2, status: "queued" }))

    const result = await launchAudit(projectId, "DEPOT", "key-1")

    expect(result).toMatchObject({ ok: true, value: { runId: RUN_2 } })
    expect(await prisma.devAudit.count()).toBe(2)
  })

  it("starts a single audit under two simultaneous launches", async () => {
    replyCreated(auditRun({ status: "queued" }))
    replyRun(auditRun({ status: "queued" }))

    const results = await Promise.all([
      launchAudit(projectId, "DEPOT", "key-1"),
      launchAudit(projectId, "DEPOT", "key-2"),
    ])

    expect(posts()).toHaveLength(1)
    expect(results).toEqual(
      expect.arrayContaining([
        { ok: true, value: { id: (await storedAudit()).id, runId: RUN_1 } },
        { ok: false, error: { code: "audit_active" } },
      ]),
    )
  })

  it("refuses a project without repository", async () => {
    const withoutRepo = await seedDevProject({ repo: null })

    const result = await launchAudit(withoutRepo, "DEPOT", "key-1")

    expect(result).toEqual({ ok: false, error: { code: "no_repo" } })
    expect(fake.requests).toHaveLength(0)
  })

  it("starts a new run when an audit is launched again after a failure", async () => {
    await seedAudit({ status: "FAILED" })
    replyCreated(auditRun({ id: RUN_2, status: "queued" }))

    const result = await launchAudit(projectId, "DEPOT", "key-2")

    expect(result).toMatchObject({ ok: true, value: { runId: RUN_2 } })
    expect(posts().map(({ path }) => path)).toEqual(["/runs"])
    expect((await storedAudit()).status).toBe("FAILED")
  })

  it("starts a new run when the key only finds a finished one", async () => {
    // La réponse du premier envoi s'est perdue : son run a tourné, puis fini, sous la clé que la modale garde.
    const finished = await seedDoneDevAudit({ projectId, runId: RUN_1 })
    fake.reply("POST", "/runs", { status: 200, body: auditRun({ status: "done" }) })
    replyCreated(auditRun({ id: RUN_2, status: "queued" }))

    const result = await launchAudit(projectId, "DEPOT", "key-1")

    const [replayed, fresh] = posts().map(({ body }) => body as { idempotency_key: string })
    expect(result).toMatchObject({ ok: true, value: { runId: RUN_2 } })
    expect(result).not.toMatchObject({ value: { id: finished } })
    expect(fresh?.idempotency_key).not.toBe(replayed?.idempotency_key)
  })

  it("keeps a single audit when a read attaches the run before the launch records it", async () => {
    const { createRun: send } = await vi.importActual<typeof import("@/server/agent-os/client")>(
      "@/server/agent-os/client",
    )
    replyCreated(auditRun({ status: "queued" }))
    replyPage(auditRun({ status: "queued" }))
    vi.mocked(createRun).mockImplementationOnce(async (...args) => {
      const created = await send(...args)
      await syncDevRuns()
      return created
    })

    const result = await launchAudit(projectId, "DEPOT", "key-1")

    const [audit, ...others] = await storedAudits()
    expect(others).toHaveLength(0)
    expect(result).toEqual({ ok: true, value: { id: audit?.id, runId: RUN_1 } })
  })
})

describe("launchAudit, on a site", () => {
  const setSiteUrl = (siteUrl: string | null = SITE) =>
    prisma.devProject.update({ where: { id: projectId }, data: { siteUrl } })

  it("lets a site audit start while the repository is audited", async () => {
    await setSiteUrl()
    await seedAudit()
    replyCreated(auditRun({ id: RUN_2, status: "queued", request: siteRequest }))

    const result = await launchAudit(projectId, "SITE", "key-1")

    expect(result).toMatchObject({ ok: true, value: { runId: RUN_2 } })
    expect((await storedAudit(RUN_2)).site).toBe(SITE)
    expect(posts().map(({ body }) => body)).toEqual([
      { request: siteRequest, idempotency_key: "key-1" },
    ])
  })

  it("lets a repository audit start while the site is audited", async () => {
    await seedAudit({ site: SITE })
    replyRun(auditRun({ request: siteRequest }))
    replyCreated(auditRun({ id: RUN_2, status: "queued" }))

    const result = await launchAudit(projectId, "DEPOT", "key-1")

    expect(result).toMatchObject({ ok: true, value: { runId: RUN_2 } })
    expect(posts().map(({ body }) => body)).toEqual([
      { request: { type: "audit", repo: REPO }, idempotency_key: "key-1" },
    ])
  })

  it("refuses a second site audit while one runs on the project", async () => {
    await setSiteUrl()
    await seedAudit({ site: SITE })
    replyRun(auditRun({ request: siteRequest }))

    const result = await launchAudit(projectId, "SITE", "key-1")

    expect(result).toEqual({ ok: false, error: { code: "audit_active" } })
    expect(posts()).toHaveLength(0)
  })

  it("refuses a site audit on a project without site", async () => {
    const result = await launchAudit(projectId, "SITE", "key-1")

    expect(result).toEqual({ ok: false, error: { code: "no_site" } })
    expect(fake.requests).toHaveLength(0)
  })

  it("refuses a site audit on a project without repository", async () => {
    const withoutRepo = await seedDevProject({ repo: null, siteUrl: SITE })

    const result = await launchAudit(withoutRepo, "SITE", "key-1")

    expect(result).toEqual({ ok: false, error: { code: "no_repo" } })
    expect(fake.requests).toHaveLength(0)
  })

  it("refuses a site that resolves to an internal address", async () => {
    await setSiteUrl()
    vi.mocked(guardedLookup).mockImplementationOnce((hostname, _options, callback) => {
      callback(new BlockedAddressError(hostname), "", 0)
    })

    const result = await launchAudit(projectId, "SITE", "key-1")

    expect(result).toEqual({ ok: false, error: { code: "site_blocked" } })
    expect(vi.mocked(guardedLookup).mock.lastCall?.[0]).toBe("veille.example.com")
    expect(fake.requests).toHaveLength(0)
  })

  it("does not launch on an address changed since it was checked", async () => {
    await setSiteUrl()
    vi.mocked(guardedLookup).mockImplementationOnce((_hostname, _options, callback) => {
      void setSiteUrl("https://interne.example.com").then(() => {
        callback(null, "93.184.216.34", 4)
      })
    })

    const result = await launchAudit(projectId, "SITE", "key-1")

    expect(result).toEqual({ ok: false, error: { code: "site_changed" } })
    expect(posts()).toHaveLength(0)
  })

  it("keeps the address an audit visited when the project changes it", async () => {
    await setSiteUrl()
    replyCreated(auditRun({ status: "queued", request: siteRequest }))
    await launchAudit(projectId, "SITE", "key-1")
    await setSiteUrl(null)
    replyPage(auditRun({ status: "done", request: siteRequest }))
    replyFindings(RUN_1)

    await syncDevRuns()

    expect(await storedAudit()).toMatchObject({ status: "DONE", site: SITE })
  })
})

describe("syncDevRuns, on audits", () => {
  it("attaches a site audit launched outside the admin as a site audit", async () => {
    replyPage(auditRun({ status: "done", request: siteRequest }))
    replyFindings(RUN_1)

    await syncDevRuns()

    expect(await storedAudit()).toMatchObject({ projectId, site: SITE })
  })

  it("stores the page of a finding", async () => {
    await seedAudit({ site: SITE })
    replyPage(auditRun({ status: "done", request: siteRequest }))
    replyFindings(RUN_1, [
      finding({ category: "accessibility", page: "/fr/services", path: null, line: null }),
    ])

    await syncDevRuns()

    expect((await storedAudit()).findings).toMatchObject([
      { category: "ACCESSIBILITY", page: "/fr/services", path: null },
    ])
  })

  it("stores the findings once under two simultaneous reads", async () => {
    const id = await seedAudit()
    replyPage(auditRun({ status: "done" }))
    replyFindings(RUN_1)
    const held = await holdWrite((tx) => lockRow(tx, "DevAudit", id))

    const readings = await held.resolveAfterCommit(Promise.all([syncDevRuns(), syncDevRuns()]))

    expect(readings.map(({ stale }) => stale)).toEqual([false, false])
    const audit = await storedAudit()
    expect(audit.status).toBe("DONE")
    expect(audit.findingsReadAt).not.toBeNull()
    expect((await storedAudits())[0]?.findings).toMatchObject([
      { position: 0, severity: "CRITIQUE", category: "SECURITY", state: "OUVERT" },
      { position: 1, severity: "MOYENNE", category: "DEPENDENCY", path: null, line: null },
      { position: 2, severity: "BASSE", category: "DOCS", path: "src/feed.ts", line: 42 },
    ])
  })

  it("keeps the audit to read again when its findings cannot be read", async () => {
    await seedAudit()
    replyPage(auditRun({ status: "done" }))
    fake.reply("GET", `/runs/${RUN_1}/findings`, { drop: true })

    const reading = await syncDevRuns()

    // L'état du run, lui, est connu : la lecture n'est pas périmée, l'échec est journalisé.
    expect(reading.stale).toBe(false)
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: "dev_audit:findings_unread" }),
    )
    expect(await storedAudit()).toMatchObject({ status: "RUNNING", findingsReadAt: null })

    fake.reset()
    replyPage(auditRun({ status: "done" }))
    replyFindings(RUN_1)
    await syncDevRuns()

    expect((await storedAudit()).findings).toHaveLength(3)
  })

  it("moves an audit out of the queue once its run finished, its findings still unread", async () => {
    await seedAudit({ status: "QUEUED" })
    replyPage(auditRun({ status: "done" }))
    fake.reply("GET", `/runs/${RUN_1}/findings`, { drop: true })

    await syncDevRuns()

    expect(await storedAudit()).toMatchObject({ status: "RUNNING", findingsReadAt: null })
  })

  it("marks an audit purged before its findings were read as failed", async () => {
    await seedAudit()
    replyPage()
    fake.reply("GET", `/runs/${RUN_1}`, {
      status: 404,
      body: { code: "run_not_found", request_id: null },
    })

    const reading = await syncDevRuns()

    expect(reading.stale).toBe(false)
    expect(await storedAudit()).toMatchObject({
      status: "FAILED",
      failureReason: AUDIT_FINDINGS_LOST_REASON,
    })
  })

  it("records the failure of a run and its dates", async () => {
    await seedAudit()
    const todo = [
      {
        label: "Sécurité",
        status: "completed" as const,
        started_at: "2027-01-04T09:02:00Z",
        finished_at: "2027-01-04T09:05:00Z",
      },
    ]
    replyPage(
      auditRun({
        status: "failed",
        failure_reason: "scanner_failed",
        todo,
        updated_at: "2027-01-04T09:12:00Z",
      }),
    )

    await syncDevRuns()

    expect(await storedAudit()).toMatchObject({
      status: "FAILED",
      failureReason: "scanner_failed",
      startedAt: new Date("2027-01-04T09:02:00Z"),
      finishedAt: new Date("2027-01-04T09:12:00Z"),
    })
  })

  it("attaches an audit launched outside the admin to its project", async () => {
    replyPage(auditRun({ status: "done", request: { type: "audit", repo: "Acme/Agent-Veille" } }))
    replyFindings(RUN_1)

    await syncDevRuns()

    const audit = await storedAudit()
    expect(audit).toMatchObject({ projectId, status: "DONE" })
    expect(audit.findings).toHaveLength(3)
  })

  it("ignores an audit of a repository nobody follows", async () => {
    replyPage(auditRun({ request: { type: "audit", repo: "acme/inconnu" } }))

    await syncDevRuns()

    expect(await prisma.devAudit.count()).toBe(0)
  })
})

describe("findSyncedDevAudit", () => {
  const todo = [
    {
      label: "Sécurité",
      status: "completed" as const,
      started_at: "2027-01-04T09:02:00Z",
      finished_at: "2027-01-04T09:05:00Z",
    },
  ]
  const tasks = [{ label: "Sécurité", state: "done", durationMs: 180_000 }]

  it("gives an open run the task list of its session", async () => {
    const id = await seedAudit()
    replyPage(auditRun({ todo }))
    // Une liste différente sur le run relu : elle ne doit pas primer sur celle de la page de runs.
    replyRun(auditRun({ todo: todo.map((task) => ({ ...task, label: "Docs" })) }))

    const page = await findSyncedDevAudit(id)

    expect(page).toMatchObject({ audit: { id, status: "RUNNING" }, runKept: true, tasks })
  })

  it("reads the task list a finished run keeps at agent-os, with the findings it just recorded", async () => {
    const id = await seedAudit()
    replyPage(auditRun({ status: "done", todo }))
    replyRun(auditRun({ status: "done", todo }))
    replyFindings(RUN_1)

    const page = await findSyncedDevAudit(id)

    expect(page).toMatchObject({ audit: { status: "DONE" }, runKept: true, tasks })
    expect(page?.audit.findings).toHaveLength(3)
  })

  it("has neither thread nor task list for a run agent-os purged", async () => {
    const id = await seedDoneAudit()
    replyPage()
    fake.reply("GET", `/runs/${RUN_1}`, {
      status: 404,
      body: { code: "run_not_found", request_id: null },
    })

    const page = await findSyncedDevAudit(id)

    expect(page).toMatchObject({ audit: { id }, runKept: false, tasks: null })
  })

  it("keeps the audit and its thread when agent-os does not answer in time", async () => {
    const id = await seedDoneAudit()
    fake.reply("GET", "/runs", { hang: true })
    fake.reply("GET", `/runs/${RUN_1}`, { hang: true })

    const page = await findSyncedDevAudit(id, 50)

    expect(page).toMatchObject({ audit: { id, status: "DONE" }, runKept: true, tasks: null })
  })

  it("knows nothing of an audit that does not exist", async () => {
    const page = await findSyncedDevAudit(devAuditIdSchema.parse("inconnu"))

    expect(page).toBeNull()
  })
})

describe("createFindingCard", () => {
  it("creates one card for a finding under two clicks", async () => {
    const id = await seedDevFinding({
      auditId: await seedDoneAudit(),
      title: "Flux lu sans délai\nd'expiration",
    })

    const results = await Promise.all([createFindingCard(id), createFindingCard(id)])

    const [card, ...others] = await prisma.devCard.findMany()
    expect(others).toHaveLength(0)
    expect(card).toMatchObject({
      projectId,
      title: "Flux lu sans délai d'expiration",
      type: "AUDIT",
      priority: "HAUTE",
      status: "BACKLOG",
      origin: "AUDIT",
      notes: "Un flux qui ne répond pas bloque la collecte.\n\nsrc/feed.ts:42",
    })
    expect(results).toEqual(
      expect.arrayContaining([
        { ok: true, value: { cardId: card?.id, number: card?.number } },
        { ok: false, error: { code: "card_exists", number: card?.number } },
      ]),
    )
    expect((await storedFinding(id)).cardId).toBe(card?.id)
  })

  it("stores the notes of a card with plain line breaks", async () => {
    const id = await seedDevFinding({
      auditId: await seedDoneAudit(),
      detail: "Un flux bloque la collecte.\r\nLa file grossit.",
      path: null,
      line: null,
    })

    await createFindingCard(id)

    const card = await prisma.devCard.findFirstOrThrow()
    expect(card.notes).toBe("Un flux bloque la collecte.\nLa file grossit.")
  })

  it("reopens a finding whose card was deleted", async () => {
    const id = await seedDevFinding({ auditId: await seedDoneAudit(), state: "ACCEPTE" })
    const created = await createFindingCard(id)

    await deleteDevCard((created.ok && created.value.cardId) || expect.fail("no card"))

    expect(await storedFinding(id)).toMatchObject({ cardId: null, state: "OUVERT" })
  })
})

describe("updateFinding", () => {
  it("changes the state and the severity", async () => {
    const id = await seedDevFinding({ auditId: await seedDoneAudit() })

    await updateFinding(id, { state: "ACCEPTE", severity: "BASSE" })

    expect(await storedFinding(id)).toMatchObject({ state: "ACCEPTE", severity: "BASSE" })
  })

  it("leaves the state of a carded finding to its card", async () => {
    const id = await seedDevFinding({ auditId: await seedDoneAudit() })
    await createFindingCard(id)

    await updateFinding(id, { state: "ACCEPTE", severity: "BASSE" })

    expect(await storedFinding(id)).toMatchObject({ state: "OUVERT", severity: "BASSE" })
  })

  it("refuses a stale version", async () => {
    const id = await seedDevFinding({ auditId: await seedDoneAudit() })
    const version = await storedRecordVersion(storedFinding(id))
    await updateFinding(id, { state: "CORRIGE", severity: "HAUTE" })

    const result = await updateFinding(id, { state: "ACCEPTE", severity: "HAUTE" }, version)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect((await storedFinding(id)).state).toBe("CORRIGE")
  })
})

describe("deleteFinding", () => {
  it("deletes a finding and keeps its card", async () => {
    const id = await seedDevFinding({ auditId: await seedDoneAudit() })
    await createFindingCard(id)

    const result = await deleteFinding(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.devFinding.count()).toBe(0)
    expect(await prisma.devCard.count()).toBe(1)
  })
})

describe("deleteAudit", () => {
  it("deletes an audit with its findings and keeps their cards", async () => {
    const id = await seedDoneAudit()
    const cardId = await seedDevCard({ projectId })
    await seedDevFinding({ auditId: id, cardId })

    const result = await deleteAudit(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.devFinding.count()).toBe(0)
    expect(await prisma.devCard.count()).toBe(1)
  })

  it("does not bring back a deleted audit at the next read", async () => {
    await deleteAudit(await seedDoneAudit())
    replyPage(auditRun({ status: "done" }))
    replyFindings(RUN_1)

    await syncDevRuns()

    expect(await prisma.devAudit.count()).toBe(0)
  })

  it("refuses to delete a running audit", async () => {
    const id = await seedAudit()

    const result = await deleteAudit(id)

    expect(result).toEqual({ ok: false, error: { code: "run_active" } })
    expect(await prisma.devAudit.count()).toBe(1)
  })

  it("reports an audit that no longer exists", async () => {
    const result = await deleteAudit(devAuditIdSchema.parse("gone"))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
