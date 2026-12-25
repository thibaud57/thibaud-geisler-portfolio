import { beforeEach, describe, expect, it, vi } from "vitest"

import type { RunOut } from "@/generated/agent-os/types.gen"
import { devSpecSessionIdSchema, type DevCardId, type DevProjectId } from "@/lib/ids"
import { specSessionInputSchema } from "@/lib/schemas/dev-spec-session"
import { createRun } from "@/server/agent-os/client"
import { findDevCard } from "@/server/queries/dev-cards"
import { fakeRunRoutes, installFakeAgentOs } from "@/testing/agent-os"
import {
  AT,
  ATTACHMENT_ID,
  RUN_1,
  RUN_2,
  RUN_3,
  sessionRun,
  specsRequest,
} from "@/testing/agent-os-fixtures"
import {
  prisma,
  resetDatabase,
  seedDevCard,
  seedDevProject,
  seedDevSpecSession,
} from "@/testing/prisma"

import { syncDevRuns } from "./dev-runs"
import { launchSpecSession, retrySpecSession } from "./spec-sessions"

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

const fake = installFakeAgentOs(config)
const { replyCreated, replyPage, replyRun, posts } = fakeRunRoutes(fake)

const REPO = "acme/agent-veille"
const ADDRESS = "https://docs.example.com/alertes"
// De part et d'autre de la date que porte une session semée.
const EARLIER = "2027-01-03T09:00:00Z"
const LATER = "2027-01-05T09:00:00Z"

let projectId: DevProjectId

beforeEach(async () => {
  await resetDatabase(["DevProject"])
  projectId = await seedDevProject({ repo: REPO })
})

const sessionInput = (overrides: Record<string, unknown> = {}) =>
  specSessionInputSchema.parse({
    type: "DECOUPAGE",
    projectId,
    feature: "Alertes",
    newFeature: "false",
    instructions: "Découper les alertes par canal.",
    ...overrides,
  })

const quickSpecInput = (overrides: Record<string, unknown> = {}) =>
  sessionInput({
    type: "SPEC_RAPIDE",
    title: "Alerte envoyée deux fois",
    instructions: "Une même alerte part deux fois.",
    ...overrides,
  })

const quickSpecRequest = {
  type: "quick_spec",
  repo: REPO,
  feature: "Alertes",
  slug: "alerte-envoyee-deux-fois",
  instructions: "Une même alerte part deux fois.",
} as const

const quickSpecRun = (overrides: Partial<RunOut> = {}): RunOut =>
  sessionRun({ request: quickSpecRequest, ...overrides })

const storedSessions = () => prisma.devSpecSession.findMany({ orderBy: { runCreatedAt: "asc" } })

const storedSession = () => prisma.devSpecSession.findUniqueOrThrow({ where: { runId: RUN_1 } })

const seedCard = () => seedDevCard({ projectId, title: "Alerte envoyée deux fois" })

const seedCardSession = (
  cardId: DevCardId,
  data: Partial<Parameters<typeof seedDevSpecSession>[0]> = {},
) =>
  seedDevSpecSession({
    projectId,
    cardId,
    runId: RUN_1,
    type: "SPEC_RAPIDE",
    slug: "alerte-envoyee-deux-fois",
    ...data,
  })

describe("launchSpecSession", () => {
  it("records the session with its run", async () => {
    const composed = `Découper les alertes par canal.\n\nSources :\n- ${ADDRESS}`
    const request = { ...specsRequest, instructions: composed, sources: [ATTACHMENT_ID] }
    replyCreated(sessionRun({ request }))

    const result = await launchSpecSession(
      sessionInput({
        attachmentIds: [ATTACHMENT_ID],
        attachmentNames: ["cadrage-alertes.pdf"],
        urls: [ADDRESS],
      }),
      "key-1",
    )

    const session = await storedSession()
    expect(result).toEqual({ ok: true, value: { id: session.id, runId: RUN_1 } })
    expect(session).toMatchObject({
      projectId,
      type: "DECOUPAGE",
      feature: "Alertes",
      newFeature: false,
      document: null,
      title: null,
      slug: null,
      instructions: composed,
      sourceNames: ["cadrage-alertes.pdf", ADDRESS],
      cardId: null,
      status: "QUEUED",
      runCreatedAt: new Date(AT),
      runUpdatedAt: new Date(AT),
    })
    expect(posts().map(({ body }) => body)).toEqual([{ request, idempotency_key: "key-1" }])
  })

  it("asks for the document of a document session", async () => {
    const request: RunOut["request"] = {
      type: "document",
      repo: REPO,
      feature: "Alertes",
      new_feature: true,
      document: "architecture",
      sources: [],
    }
    replyCreated(sessionRun({ request }))

    await launchSpecSession(
      sessionInput({
        type: "DOCUMENT",
        document: "ARCHITECTURE",
        newFeature: "true",
        instructions: "",
      }),
      "key-1",
    )

    expect(posts().map(({ body }) => body)).toEqual([{ request, idempotency_key: "key-1" }])
    expect(await storedSession()).toMatchObject({
      type: "DOCUMENT",
      document: "ARCHITECTURE",
      newFeature: true,
      instructions: null,
    })
  })

  it("writes nothing when agent-os refuses", async () => {
    fake.reply("POST", "/runs", {
      status: 409,
      body: { code: "branch_exists", request_id: null },
    })

    const result = await launchSpecSession(sessionInput(), "key-1")

    expect(result).toMatchObject({
      ok: false,
      error: { code: "agent_os", error: { code: "rejected", reason: "branch_exists" } },
    })
    expect(await storedSessions()).toHaveLength(0)
  })

  it.each([
    ["project_not_found", { projectId: "gone" }],
    ["no_repo", { projectId: "without-repo" }],
  ])("refuses a launch with %s", async (code, overrides) => {
    await seedDevProject({ id: "without-repo", name: "Tri des factures", repo: null })

    const result = await launchSpecSession(sessionInput(overrides), "key-1")

    expect(result).toEqual({ ok: false, error: { code } })
    expect(fake.requests).toHaveLength(0)
  })

  it("refuses a second active session for a card", async () => {
    const cardId = await seedCard()
    replyCreated(quickSpecRun())
    replyRun(quickSpecRun())

    const results = await Promise.all([
      launchSpecSession(quickSpecInput({ cardId }), "key-1"),
      launchSpecSession(quickSpecInput({ cardId }), "key-2"),
    ])

    expect(posts()).toHaveLength(1)
    expect(results).toEqual(
      expect.arrayContaining([
        { ok: true, value: { id: (await storedSession()).id, runId: RUN_1 } },
        { ok: false, error: { code: "card_busy" } },
      ]),
    )
  })

  it("launches again for a card whose session failed", async () => {
    const cardId = await seedCard()
    await seedCardSession(cardId)
    replyRun(quickSpecRun({ status: "failed" }))
    replyCreated(quickSpecRun({ id: RUN_2 }))

    const result = await launchSpecSession(quickSpecInput({ cardId }), "key-2")

    expect(result).toMatchObject({ ok: true, value: { runId: RUN_2 } })
  })

  it("refuses a launch while an older session of the card runs again", async () => {
    const cardId = await seedCard()
    await seedCardSession(cardId)
    await seedCardSession(cardId, {
      runId: RUN_2,
      status: "FAILED",
      runCreatedAt: new Date("2027-01-05T09:00:00Z"),
    })
    replyRun(quickSpecRun({ status: "running" }))
    replyRun(quickSpecRun({ id: RUN_2, status: "failed" }))
    replyCreated(quickSpecRun({ id: RUN_3 }))

    const result = await launchSpecSession(quickSpecInput({ cardId }), "key-1")

    expect(result).toEqual({ ok: false, error: { code: "card_busy" } })
    expect(posts()).toHaveLength(0)
  })

  it.each([
    [
      "agent-os refuses the edited form under its old key",
      { status: 409, body: { code: "idempotency_conflict", request_id: null } },
      { title: "Alerte reçue en triple", instructions: "Elle part trois fois." },
    ],
    [
      "the run its key replays has finished",
      { status: 200, body: quickSpecRun({ status: "done" }) },
      {},
    ],
  ])(
    "launches under a new key, leaving the earlier session, when %s",
    async (_case, answer, edits) => {
      await seedDevSpecSession({
        projectId,
        runId: RUN_1,
        type: "SPEC_RAPIDE",
        title: "Alerte envoyée deux fois",
        slug: "alerte-envoyee-deux-fois",
        instructions: "Une même alerte part deux fois.",
      })
      const before = await storedSession()
      fake.reply("POST", "/runs", answer)
      replyCreated(quickSpecRun({ id: RUN_2 }))

      const result = await launchSpecSession(quickSpecInput(edits), "key-1")

      const [first, fresh] = posts().map(({ body }) => body as { idempotency_key: string })
      expect(result).toMatchObject({ ok: true, value: { runId: RUN_2 } })
      expect(fresh?.idempotency_key).not.toBe(first?.idempotency_key)
      expect(await storedSession()).toEqual(before)
    },
  )

  it("completes the session of a key replayed with the same form", async () => {
    await seedDevSpecSession({
      projectId,
      runId: RUN_1,
      type: "SPEC_RAPIDE",
      slug: "alerte-envoyee-deux-fois",
    })
    fake.reply("POST", "/runs", { status: 200, body: quickSpecRun() })

    const result = await launchSpecSession(quickSpecInput(), "key-1")

    expect(result).toMatchObject({ ok: true, value: { runId: RUN_1 } })
    expect(posts()).toHaveLength(1)
    expect(await storedSession()).toMatchObject({ title: "Alerte envoyée deux fois" })
  })

  it("keeps the card of the session in the app and sends none to agent-os", async () => {
    const cardId = await seedCard()
    replyCreated(quickSpecRun())

    await launchSpecSession(quickSpecInput({ cardId }), "key-1")

    expect(posts().map(({ body }) => body)).toEqual([
      {
        request: { ...quickSpecRequest, new_feature: false, sources: [] },
        idempotency_key: "key-1",
      },
    ])
    expect(await storedSession()).toMatchObject({
      cardId,
      title: "Alerte envoyée deux fois",
      slug: "alerte-envoyee-deux-fois",
    })
  })

  it.each([
    ["a session that is not a quick spec", "DECOUPAGE", REPO],
    ["a card of another project", "SPEC_RAPIDE", "acme/tri-factures"],
  ])("keeps no card for %s", async (_case, type, cardRepo) => {
    const owner =
      cardRepo === REPO ? projectId : await seedDevProject({ name: "Tri", repo: cardRepo })
    const cardId = await seedDevCard({ projectId: owner })
    replyCreated(type === "SPEC_RAPIDE" ? quickSpecRun() : sessionRun())

    const result = await launchSpecSession(
      type === "SPEC_RAPIDE" ? quickSpecInput({ cardId }) : sessionInput({ cardId }),
      "key-1",
    )

    expect(result.ok).toBe(true)
    expect((await storedSession()).cardId).toBeNull()
  })

  it("completes a session the read attached before the write", async () => {
    const { createRun: send } = await vi.importActual<typeof import("@/server/agent-os/client")>(
      "@/server/agent-os/client",
    )
    const cardId = await seedCard()
    replyCreated(quickSpecRun())
    replyPage(quickSpecRun())
    vi.mocked(createRun).mockImplementationOnce(async (...args) => {
      const created = await send(...args)
      await syncDevRuns()
      return created
    })

    const result = await launchSpecSession(quickSpecInput({ cardId, urls: [ADDRESS] }), "key-1")

    const [session, ...others] = await storedSessions()
    expect(others).toHaveLength(0)
    expect(result).toEqual({ ok: true, value: { id: session?.id, runId: RUN_1 } })
    expect(session).toMatchObject({
      cardId,
      title: "Alerte envoyée deux fois",
      sourceNames: [ADDRESS],
    })
  })
})

describe("retrySpecSession", () => {
  const replyRetried = (run: RunOut) => {
    fake.reply("POST", `/runs/${run.id}/retry`, { status: 200, body: run })
  }

  it("retries the run of a session and records its new state", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "FAILED" })
    replyRetried(sessionRun({ updated_at: LATER }))

    const result = await retrySpecSession(id)

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(await storedSession()).toMatchObject({ status: "QUEUED" })
  })

  it("refuses to retry while another session of the card runs", async () => {
    const cardId = await seedCard()
    const id = await seedCardSession(cardId, { status: "FAILED" })
    await seedCardSession(cardId, { runId: RUN_2 })
    replyRun(quickSpecRun({ status: "failed" }))
    replyRun(quickSpecRun({ id: RUN_2, status: "running" }))

    const result = await retrySpecSession(id)

    expect(result).toEqual({ ok: false, error: { code: "card_busy" } })
    expect(posts()).toHaveLength(0)
  })

  it("finds no session once it is gone", async () => {
    const result = await retrySpecSession(devSpecSessionIdSchema.parse("gone"))

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
    expect(fake.requests).toHaveLength(0)
  })
})

describe("syncDevRuns, on spec sessions", () => {
  it("attaches a session launched outside the admin with its feature, a quick spec without title included", async () => {
    replyPage(
      quickSpecRun({ status: "running" }),
      sessionRun({
        id: RUN_2,
        request: {
          type: "document",
          repo: REPO,
          feature: "Collecte",
          new_feature: true,
          document: "design",
        },
        created_at: "2026-11-30T10:00:00Z",
      }),
    )

    await syncDevRuns()

    expect(await storedSessions()).toMatchObject([
      {
        projectId,
        type: "SPEC_RAPIDE",
        feature: "Alertes",
        newFeature: false,
        title: null,
        slug: "alerte-envoyee-deux-fois",
        instructions: "Une même alerte part deux fois.",
        sourceNames: [],
        cardId: null,
        status: "RUNNING",
      },
      { type: "DOCUMENT", feature: "Collecte", newFeature: true, document: "DESIGN" },
    ])
  })

  it("matches the repository whatever its case", async () => {
    replyPage(
      sessionRun({ request: { ...specsRequest, repo: "Acme/Agent-Veille" } }),
      sessionRun({ id: RUN_2, request: { ...specsRequest, repo: "acme/inconnu" } }),
    )

    await syncDevRuns()

    expect(await storedSessions()).toMatchObject([{ projectId, runId: RUN_1 }])
  })

  it("ignores a follow-up run, which belongs to an earlier session", async () => {
    replyPage(sessionRun({ id: RUN_2, parent_run_id: RUN_1 }))

    await syncDevRuns()

    expect(await storedSessions()).toHaveLength(0)
  })

  it("dates a session by its last move at agent-os, its state unchanged", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1 })
    replyPage(sessionRun({ status: "running", updated_at: LATER }))

    await syncDevRuns()

    expect((await storedSession()).runUpdatedAt).toEqual(new Date(LATER))
  })

  it("writes nothing on a session that has not moved", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1, runUpdatedAt: new Date(LATER) })
    const before = await storedSession()
    replyPage(sessionRun({ status: "running", updated_at: LATER }))

    await syncDevRuns()

    expect(await storedSession()).toEqual(before)
  })

  it.each(["DONE", "QUEUED"] as const)(
    "ignores an older reading of a session already seen %s",
    async (status) => {
      await seedDevSpecSession({ projectId, runId: RUN_1, status })
      const before = await storedSession()
      replyPage(sessionRun({ status: "running", updated_at: EARLIER }))

      await syncDevRuns()

      expect(await storedSession()).toEqual(before)
    },
  )

  it("copies the failure of a run", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1 })
    replyPage(sessionRun({ status: "failed", failure_reason: "worker_lost", updated_at: LATER }))

    await syncDevRuns()

    expect(await storedSession()).toMatchObject({
      status: "FAILED",
      failureReason: "worker_lost",
      abandonedAt: null,
    })
  })

  it("settles a session agent-os has purged and frees its card", async () => {
    const cardId = await seedCard()
    await seedCardSession(cardId)
    replyPage()
    fake.reply("GET", `/runs/${RUN_1}`, {
      status: 404,
      body: { code: "run_not_found", request_id: null },
    })

    await syncDevRuns()

    expect((await storedSession()).abandonedAt).not.toBeNull()
    expect(await findDevCard(cardId)).toMatchObject({
      session: null,
      launch: { kind: "write_spec" },
    })
  })

  it("settles a session abandoned outside the admin", async () => {
    const cardId = await seedCard()
    await seedCardSession(cardId)
    replyPage(quickSpecRun({ status: "failed", abandoned_at: "2027-01-04T10:00:00Z" }))

    await syncDevRuns()

    expect((await storedSession()).abandonedAt).toEqual(new Date("2027-01-04T10:00:00Z"))
  })

  it("gives a card its running session behind a newer failed one", async () => {
    const cardId = await seedCard()
    const running = await seedCardSession(cardId)
    await seedCardSession(cardId, {
      runId: RUN_2,
      status: "FAILED",
      runCreatedAt: new Date("2027-01-05T09:00:00Z"),
    })

    const card = await findDevCard(cardId)

    expect(card?.session?.id).toBe(running)
  })

  it("gives a card its running session and the title that names it", async () => {
    const cardId = await seedCard()
    const id = await seedCardSession(cardId)

    const card = await findDevCard(cardId)

    expect(card).toMatchObject({
      session: { id, runId: RUN_1, status: "RUNNING", title: "alerte-envoyee-deux-fois" },
      launch: { kind: "none" },
    })
  })
})
