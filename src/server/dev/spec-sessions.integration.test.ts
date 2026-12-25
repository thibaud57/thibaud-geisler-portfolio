import { beforeEach, describe, expect, it, vi } from "vitest"

import type { RunOut } from "@/generated/agent-os/types.gen"
import { devSpecSessionIdSchema, type DevCardId, type DevProjectId } from "@/lib/ids"
import { specSessionInputSchema } from "@/lib/schemas/dev-spec-session"
import { logger } from "@/lib/logger"
import { createRun, sendRunMessage } from "@/server/agent-os/client"
import { findDevCard, findDevCards } from "@/server/queries/dev-cards"
import { fakeRunRoutes, installFakeAgentOs } from "@/testing/agent-os"
import {
  AT,
  ATTACHMENT_ID,
  RUN_1,
  RUN_2,
  RUN_3,
  producedSpecOut,
  runOut,
  sessionRun,
  quickSpecRequest,
  specsRequest,
} from "@/testing/agent-os-fixtures"
import {
  prisma,
  resetDatabase,
  seedDevCard,
  seedDevCardRun,
  seedDevProject,
  seedDevPullRequest,
  seedDevSpecSession,
  seedDevSpecTurn,
} from "@/testing/prisma"

import { findSyncedDevSpecSession, syncDevRuns } from "./dev-runs"
import {
  abandonSpecSession,
  launchSpecSession,
  requestFollowUp,
  retrySpecSession,
} from "./spec-sessions"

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
  return {
    ...actual,
    createRun: vi.fn(actual.createRun),
    sendRunMessage: vi.fn(actual.sendRunMessage),
  }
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
        { ok: false, error: { code: "card_busy", by: "session" } },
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

    expect(result).toEqual({ ok: false, error: { code: "card_busy", by: "session" } })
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

    expect(result).toEqual({ ok: false, error: { code: "card_busy", by: "session" } })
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
      session: { id, status: "RUNNING", title: "alerte-envoyee-deux-fois" },
      launch: { kind: "none" },
    })
  })
})

const PR_URL = "https://github.com/acme/agent-veille/pull/191"

const SCHEMA = producedSpecOut("01", "schema")
const SCREEN = producedSpecOut("02", "ecran", { depends_on: ["01"] })
const SUMMARY = producedSpecOut("03", "resume")

/** Le premier run d'une session, fini avec sa pull request et ses deux specs. */
const doneRun = (overrides: Partial<RunOut> = {}): RunOut =>
  sessionRun({
    status: "done",
    pr_url: PR_URL,
    produced_specs: [SCHEMA, SCREEN],
    updated_at: LATER,
    ...overrides,
  })

/** Une retouche du premier run, créée après lui. */
const followUpRun = (overrides: Partial<RunOut> = {}): RunOut =>
  sessionRun({
    id: RUN_2,
    parent_run_id: RUN_1,
    created_at: LATER,
    updated_at: LATER,
    ...overrides,
  })

const storedCards = () =>
  prisma.devCard.findMany({
    orderBy: { number: "asc" },
    select: {
      id: true,
      projectId: true,
      title: true,
      type: true,
      priority: true,
      origin: true,
      status: true,
      subproject: true,
      notes: true,
      specSessionId: true,
    },
  })

const cardRefs = async () => (await storedCards()).map(({ subproject }) => subproject)

const turnRunIds = async () => {
  const turns = await prisma.devSpecTurn.findMany({ orderBy: { runCreatedAt: "asc" } })
  return turns.map(({ runId }) => runId)
}

const onlySession = () => prisma.devSpecSession.findFirstOrThrow({ include: { pullRequest: true } })

const replyMessage = (runId: string, run: RunOut, status = 201) => {
  fake.reply("POST", `/runs/${runId}/messages`, { status, body: run })
}

const replyNotFound = (method: "GET" | "POST", path: string) => {
  fake.reply(method, path, { status: 404, body: { code: "run_not_found", request_id: null } })
}

/** Une session à deux tours, le second étant celui qu'elle montre. */
async function seedFollowedSession(data: Partial<Parameters<typeof seedDevSpecSession>[0]> = {}) {
  const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
  await seedDevSpecTurn({ sessionId: id, runId: RUN_2, runCreatedAt: new Date(LATER) })
  await prisma.devSpecSession.update({
    where: { id },
    data: { runId: RUN_2, status: "FAILED", failureReason: "session_error", ...data },
  })
  return id
}

describe("syncDevRuns, on the result of a session", () => {
  it.each([
    ["a session of the app", true],
    ["a session launched elsewhere", false],
  ])(
    "places one card per spec, once, under two simultaneous reads, for %s",
    async (_case, known) => {
      if (known) await seedDevSpecSession({ projectId, runId: RUN_1 })
      replyPage(doneRun())

      await Promise.all([syncDevRuns(), syncDevRuns()])

      const session = await onlySession()
      const card = {
        projectId,
        type: "FEATURE",
        priority: "MOYENNE",
        origin: "ADMIN",
        status: "BACKLOG",
        specSessionId: session.id,
      }
      expect(await storedCards()).toMatchObject([
        {
          ...card,
          title: "Spec schema",
          subproject: "alertes/01-schema",
          notes: "Objectif schema.",
        },
        {
          ...card,
          title: "Spec ecran",
          subproject: "alertes/02-ecran",
          notes: "Objectif ecran.\n\nDépend de : 01",
        },
      ])
      expect(session.pullRequest).toMatchObject({
        projectId,
        repo: REPO,
        number: 191,
        url: PR_URL,
        state: "OPEN",
      })
    },
  )

  it.each([
    {
      session: "a split",
      data: {},
      request: specsRequest,
      branch: "docs/specs-alertes",
    },
    {
      session: "a document",
      data: { type: "DOCUMENT", document: "ARCHITECTURE" },
      request: {
        type: "document",
        repo: REPO,
        feature: "Alertes",
        new_feature: false,
        document: "architecture",
      },
      branch: "docs/architecture-alertes",
    },
    {
      session: "a quick spec",
      data: { type: "SPEC_RAPIDE", slug: "alerte-envoyee-deux-fois" },
      request: quickSpecRequest,
      branch: "docs/quick-spec-alerte-envoyee-deux-fois",
    },
  ] as const)(
    "records the pull request of $session on its documents branch",
    async ({ data, request, branch }) => {
      await seedDevSpecSession({ projectId, runId: RUN_1, ...data })
      replyPage(doneRun({ request, produced_specs: [] }))

      await syncDevRuns()

      expect((await onlySession()).pullRequest).toMatchObject({ branch })
    },
  )

  it("keeps the pull request of a project that changed repository before its run ended", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1 })
    await prisma.devProject.update({
      where: { id: projectId },
      data: { repo: "acme/agent-alertes" },
    })
    replyPage(doneRun())

    await syncDevRuns()

    expect((await onlySession()).pullRequest).toMatchObject({ repo: REPO, url: PR_URL })
    const blocked = {
      status: "BACKLOG",
      specHref: PR_URL,
      launch: { kind: "blocked", reason: "spec_not_merged" },
    }
    expect(await findDevCards()).toMatchObject([blocked, blocked])
  })

  it("adds only the new specs after a follow-up", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1 })
    replyPage(doneRun())
    await syncDevRuns()
    const first = await storedCards()
    fake.reset()
    replyPage(
      followUpRun({ status: "done", pr_url: PR_URL, produced_specs: [SCHEMA, SCREEN, SUMMARY] }),
      doneRun(),
    )

    await syncDevRuns()

    const cards = await storedCards()
    expect(cards.slice(0, 2)).toEqual(first)
    expect(await cardRefs()).toEqual(["alertes/01-schema", "alertes/02-ecran", "alertes/03-resume"])
    expect(await prisma.devPullRequest.count()).toBe(1)
  })

  it("keeps the card of a spec removed by a follow-up", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1 })
    replyPage(doneRun())
    await syncDevRuns()
    fake.reset()
    replyPage(followUpRun({ status: "done", pr_url: PR_URL, produced_specs: [SCHEMA] }), doneRun())

    await syncDevRuns()

    const { id } = await onlySession()
    expect(await storedCards()).toMatchObject([
      { subproject: "alertes/01-schema", specSessionId: id },
      { subproject: "alertes/02-ecran", specSessionId: id },
    ])
  })

  it("gives the spec to the card that asked for it, even moved meanwhile", async () => {
    const cardId = await seedCard()
    const id = await seedCardSession(cardId)
    await prisma.devCard.update({ where: { id: cardId }, data: { status: "EN_COURS" } })
    replyPage(doneRun({ request: quickSpecRequest, produced_specs: [SCHEMA] }))

    await syncDevRuns()

    expect(await storedCards()).toMatchObject([
      {
        id: cardId,
        title: "Alerte envoyée deux fois",
        status: "EN_COURS",
        subproject: "alertes/01-schema",
        specSessionId: id,
      },
    ])
  })

  it.each(["was deleted", "took another sub-project", "moved to another project"] as const)(
    "creates a card when the asking card %s",
    async (change) => {
      const cardId = await seedCard()
      const id = await seedCardSession(cardId)
      const otherId = await seedDevProject({ name: "Tri", repo: "acme/tri-factures" })
      if (change === "was deleted") await prisma.devCard.delete({ where: { id: cardId } })
      if (change === "took another sub-project") {
        await prisma.devCard.update({
          where: { id: cardId },
          data: { subproject: "alertes/09-envoi" },
        })
      }
      if (change === "moved to another project") {
        await prisma.devCard.update({ where: { id: cardId }, data: { projectId: otherId } })
      }
      replyPage(doneRun({ request: quickSpecRequest, produced_specs: [SCHEMA] }))

      await syncDevRuns()

      const written = (await storedCards()).filter(({ specSessionId }) => specSessionId === id)
      expect(written).toMatchObject([{ projectId, subproject: "alertes/01-schema" }])
      expect(written[0]?.id).not.toBe(cardId)
    },
  )

  it("links a spec to the card that already carries its sub-project", async () => {
    const holder = await seedDevCard({
      projectId,
      title: "Schéma des alertes",
      status: "PRET",
      subproject: "alertes/01-schema",
    })
    const asking = await seedCard()
    const id = await seedCardSession(asking)
    replyPage(doneRun({ request: quickSpecRequest, produced_specs: [SCHEMA] }))

    await syncDevRuns()

    expect(await storedCards()).toMatchObject([
      { id: holder, title: "Schéma des alertes", status: "PRET", specSessionId: id },
      { id: asking, subproject: null, specSessionId: null },
    ])
  })

  it("places no card for a document", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1, type: "DOCUMENT", document: "DESIGN" })
    const request: RunOut["request"] = {
      type: "document",
      repo: REPO,
      feature: "Alertes",
      new_feature: false,
      document: "design",
    }
    replyPage(doneRun({ request }))

    await syncDevRuns()

    expect(await storedCards()).toHaveLength(0)
    expect((await onlySession()).pullRequest).toMatchObject({ number: 191 })
  })

  it.each([
    ["an empty list", []],
    ["no list", null],
  ])("ends without result when nothing was written, with %s", async (_case, produced_specs) => {
    await seedDevSpecSession({ projectId, runId: RUN_1 })
    replyPage(doneRun({ pr_url: null, produced_specs }))

    await syncDevRuns()

    expect(await onlySession()).toMatchObject({ status: "DONE", pullRequest: null })
    expect(await storedCards()).toHaveLength(0)
    expect(await prisma.devPullRequest.count()).toBe(0)
  })

  it("drops a spec it cannot read and logs it without the text of the agent", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1 })
    replyPage(doneRun({ produced_specs: [producedSpecOut("01", "e--mail"), SCREEN] }))

    await syncDevRuns()

    expect(await cardRefs()).toEqual(["alertes/02-ecran"])
    expect(logger.warn).toHaveBeenCalledWith({
      event: "dev_spec_session:spec_discarded",
      id,
      runId: RUN_1,
    })
  })
})

describe("syncDevRuns, on the turns of a session", () => {
  it("records a follow-up asked outside the admin as a turn", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
    replyPage(followUpRun({ status: "running" }))

    await syncDevRuns()

    expect(await storedSessions()).toMatchObject([
      { runId: RUN_2, status: "RUNNING", runUpdatedAt: new Date(LATER) },
    ])
    expect(await turnRunIds()).toEqual([RUN_1, RUN_2])
  })

  it("orders the turns by their creation at agent-os", async () => {
    replyPage(
      followUpRun({
        id: RUN_3,
        parent_run_id: RUN_2,
        status: "running",
        created_at: "2027-01-06T09:00:00Z",
      }),
      followUpRun({ status: "done" }),
      doneRun(),
    )

    await syncDevRuns()

    expect(await storedSessions()).toMatchObject([{ runId: RUN_3, status: "RUNNING" }])
    expect(await turnRunIds()).toEqual([RUN_1, RUN_2, RUN_3])
  })

  it("keeps the latest turn when an older one is read late", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
    await seedDevSpecTurn({ sessionId: id, runId: RUN_2, runCreatedAt: new Date(LATER) })
    await prisma.devSpecSession.update({ where: { id }, data: { runId: RUN_2 } })
    replyPage(followUpRun({ id: RUN_3, status: "failed", created_at: "2027-01-04T18:00:00Z" }))

    await syncDevRuns()

    expect(await storedSessions()).toMatchObject([{ runId: RUN_2, status: "DONE" }])
    expect(await turnRunIds()).toEqual([RUN_1, RUN_3, RUN_2])
  })

  it("takes a follow-up only once the turn it follows is read as done", async () => {
    await seedDevSpecSession({ projectId, runId: RUN_1 })
    replyPage(followUpRun({ status: "running" }))
    fake.reply("GET", `/runs/${RUN_1}`, { drop: true })
    await syncDevRuns()
    const early = await turnRunIds()
    fake.reset()
    replyPage(followUpRun({ status: "running" }))
    replyRun(doneRun())

    await syncDevRuns()

    expect(early).toEqual([RUN_1])
    expect(await turnRunIds()).toEqual([RUN_1, RUN_2])
    expect(await cardRefs()).toEqual(["alertes/01-schema", "alertes/02-ecran"])
  })

  it("gives the session back its finished state when a follow-up was abandoned elsewhere", async () => {
    await seedFollowedSession()
    replyPage(followUpRun({ status: "failed", abandoned_at: "2027-01-06T10:00:00Z" }))
    await syncDevRuns()
    fake.reset()
    replyPage(
      followUpRun({ status: "failed", updated_at: "2027-01-07T09:00:00Z" }),
      doneRun({ updated_at: LATER }),
    )

    await syncDevRuns()

    expect(await storedSessions()).toMatchObject([
      { runId: RUN_1, status: "DONE", failureReason: null, abandonedAt: null },
    ])
    expect(await turnRunIds()).toEqual([RUN_1, RUN_2])
  })
})

describe("abandonSpecSession", () => {
  const abandonedAt = "2027-01-06T10:00:00Z"

  const replyAbandoned = (run: RunOut) => {
    fake.reply("POST", `/runs/${run.id}/abandon`, { status: 200, body: run })
  }

  it("gives the session back its finished state when a follow-up is abandoned", async () => {
    const id = await seedFollowedSession()
    replyAbandoned(followUpRun({ status: "failed", abandoned_at: abandonedAt }))

    const result = await abandonSpecSession(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await storedSessions()).toMatchObject([
      { runId: RUN_1, status: "DONE", failureReason: null, abandonedAt: null },
    ])
    expect(await prisma.devSpecTurn.findUniqueOrThrow({ where: { runId: RUN_2 } })).toMatchObject({
      abandonedAt: new Date(abandonedAt),
    })
  })

  it("keeps the session, abandoned, when its first turn is abandoned", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "FAILED" })
    replyAbandoned(sessionRun({ status: "failed", abandoned_at: abandonedAt }))

    await abandonSpecSession(id)

    expect(await storedSessions()).toMatchObject([
      { runId: RUN_1, status: "FAILED", abandonedAt: new Date(abandonedAt) },
    ])
  })

  it("settles the first turn agent-os has purged", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "FAILED" })
    replyNotFound("POST", `/runs/${RUN_1}/abandon`)

    const result = await abandonSpecSession(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect((await storedSession()).abandonedAt).not.toBeNull()
  })

  it("leaves the previous turn to the session when the purged one is a follow-up", async () => {
    const id = await seedFollowedSession()
    replyNotFound("POST", `/runs/${RUN_2}/abandon`)

    await abandonSpecSession(id)

    expect(await storedSessions()).toMatchObject([
      { runId: RUN_1, status: "DONE", abandonedAt: null },
    ])
  })

  it("writes nothing when agent-os refuses", async () => {
    const id = await seedFollowedSession()
    fake.reply("POST", `/runs/${RUN_2}/abandon`, {
      status: 409,
      body: { code: "not_abandonable", request_id: null },
    })

    const result = await abandonSpecSession(id)

    expect(result).toMatchObject({
      ok: false,
      error: { code: "agent_os", error: { reason: "not_abandonable" } },
    })
    expect(await storedSessions()).toMatchObject([{ runId: RUN_2, status: "FAILED" }])
  })
})

describe("requestFollowUp", () => {
  const MESSAGE = "Ajoute une spec pour l'e-mail de résumé"

  const followUp = (id: Awaited<ReturnType<typeof seedDevSpecSession>>) =>
    requestFollowUp(id, MESSAGE, "key-1", [ATTACHMENT_ID])

  it("turns a new run into a turn of the session", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
    replyMessage(RUN_1, followUpRun())

    const result = await followUp(id)

    expect(result).toEqual({ ok: true, value: { runId: RUN_2 } })
    expect(posts().map(({ body }) => body)).toEqual([
      { message: MESSAGE, idempotency_key: "key-1", attachments: [ATTACHMENT_ID] },
    ])
    expect(await storedSessions()).toMatchObject([{ runId: RUN_2, status: "QUEUED" }])
    expect(await turnRunIds()).toEqual([RUN_1, RUN_2])
  })

  it("restarts the same run with the message, without a new turn", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "FAILED" })
    replyMessage(RUN_1, sessionRun({ updated_at: LATER }), 200)

    const result = await followUp(id)

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(await storedSessions()).toMatchObject([{ status: "QUEUED" }])
    expect(await turnRunIds()).toEqual([RUN_1])
  })

  it("completes a turn the read attached before the write", async () => {
    const { sendRunMessage: send } = await vi.importActual<
      typeof import("@/server/agent-os/client")
    >("@/server/agent-os/client")
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
    replyMessage(RUN_1, followUpRun())
    replyPage(followUpRun())
    vi.mocked(sendRunMessage).mockImplementationOnce(async (...args) => {
      const sent = await send(...args)
      await syncDevRuns()
      return sent
    })

    const result = await followUp(id)

    expect(result).toEqual({ ok: true, value: { runId: RUN_2 } })
    expect(await storedSessions()).toMatchObject([{ runId: RUN_2 }])
    expect(await turnRunIds()).toEqual([RUN_1, RUN_2])
  })

  it("reads the turn it follows when agent-os had already finished it", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "FAILED" })
    replyMessage(RUN_1, followUpRun())
    replyRun(doneRun())

    await followUp(id)

    expect(await storedSessions()).toMatchObject([{ runId: RUN_2, status: "QUEUED" }])
    expect(await cardRefs()).toEqual(["alertes/01-schema", "alertes/02-ecran"])
  })

  it("fails when the turn it follows cannot be read, and records it at the replay", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "FAILED" })
    replyMessage(RUN_1, followUpRun())
    fake.reply("GET", `/runs/${RUN_1}`, { drop: true })
    const lost = await followUp(id)
    fake.reset()
    replyMessage(RUN_1, followUpRun(), 200)
    replyRun(doneRun())

    const replayed = await followUp(id)

    expect(lost).toEqual({ ok: false, error: { code: "agent_os", error: { code: "unreachable" } } })
    expect(replayed).toEqual({ ok: true, value: { runId: RUN_2 } })
    expect(await turnRunIds()).toEqual([RUN_1, RUN_2])
  })

  it.each(["MERGED", "CLOSED"] as const)(
    "refuses a follow-up once the pull request is %s, before calling agent-os",
    async (state) => {
      const { id: pullRequestId } = await seedDevPullRequest({ projectId, state })
      const id = await seedDevSpecSession({ projectId, status: "DONE", pullRequestId })

      const result = await followUp(id)

      expect(result).toEqual({ ok: false, error: { code: "pull_request_closed" } })
      expect(fake.requests).toHaveLength(0)
    },
  )

  it.each([
    ["queued", { status: "QUEUED" }],
    ["running", { status: "RUNNING" }],
    ["waiting", { status: "WAITING" }],
    ["abandoned", { status: "FAILED", abandonedAt: new Date(LATER) }],
  ] as const)("refuses a follow-up on a session that is %s", async (_case, data) => {
    const id = await seedDevSpecSession({ projectId, ...data })

    const result = await followUp(id)

    expect(result).toEqual({ ok: false, error: { code: "input_closed" } })
    expect(fake.requests).toHaveLength(0)
  })

  it.each(["FAILED", "INTERRUPTED"] as const)(
    "leaves only the relaunch when a %s session takes no message",
    async (status) => {
      const id = await seedDevSpecSession({ projectId, runId: RUN_1, status })
      fake.reply("POST", `/runs/${RUN_1}/messages`, {
        status: 409,
        body: { code: "not_retouchable", request_id: null },
      })

      const result = await followUp(id)

      expect(result).toEqual({ ok: false, error: { code: "relaunch_only" } })
      expect(await storedSessions()).toMatchObject([{ runId: RUN_1, status }])
    },
  )

  it("replays a lost reply under its key and records the run once", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
    fake.reply("POST", `/runs/${RUN_1}/messages`, { drop: true })
    replyMessage(RUN_1, followUpRun(), 200)
    await followUp(id)

    const replayed = await followUp(id)

    expect(replayed).toEqual({ ok: true, value: { runId: RUN_2 } })
    expect(posts().map(({ body }) => body)).toMatchObject([
      { idempotency_key: "key-1" },
      { idempotency_key: "key-1" },
    ])
    expect(await turnRunIds()).toEqual([RUN_1, RUN_2])
  })

  it("writes nothing when agent-os refuses", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
    fake.reply("POST", `/runs/${RUN_1}/messages`, {
      status: 409,
      body: { code: "not_retouchable", request_id: null },
    })

    const result = await followUp(id)

    expect(result).toMatchObject({
      ok: false,
      error: { code: "agent_os", error: { reason: "not_retouchable" } },
    })
    expect(await turnRunIds()).toEqual([RUN_1])
  })

  it("lets a session born from an idle card restart its own run", async () => {
    const cardId = await seedCard()
    const id = await seedCardSession(cardId, { status: "FAILED" })
    replyRun(quickSpecRun({ status: "running" }))
    replyMessage(RUN_1, quickSpecRun({ status: "running", updated_at: LATER }), 200)

    const result = await followUp(id)

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
  })
})

describe("a card shared by runs and sessions", () => {
  const cardRun = runOut({
    id: RUN_3,
    worker: "dev",
    status: "running",
    request: { type: "implementation", repo: REPO, feature_slug: "alertes", subproject: "01" },
  })

  it.each([
    {
      start: "launch",
      act: (cardId: DevCardId) => launchSpecSession(quickSpecInput({ cardId }), "key-1"),
    },
    {
      start: "relaunch",
      act: async (cardId: DevCardId) =>
        retrySpecSession(await seedCardSession(cardId, { status: "FAILED" })),
    },
    {
      start: "follow-up",
      act: async (cardId: DevCardId) =>
        requestFollowUp(
          await seedCardSession(cardId, { status: "DONE" }),
          "Précise le cas.",
          "key-1",
          [],
        ),
    },
  ])("refuses a session while a run of its card works, at its $start", async ({ act }) => {
    const cardId = await seedCard()
    await seedDevCardRun({ cardId, runId: RUN_3 })
    replyRun(cardRun)
    replyRun(quickSpecRun({ status: "failed" }))

    const result = await act(cardId)

    expect(result).toEqual({ ok: false, error: { code: "card_busy", by: "run" } })
    expect(posts()).toHaveLength(0)
  })
})

describe("findSyncedDevSpecSession", () => {
  it("reads the runs again before the session, its result with them", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1 })
    replyPage(doneRun())
    replyRun(doneRun())

    const page = await findSyncedDevSpecSession(id)

    expect(page).toMatchObject({
      runKept: true,
      session: {
        status: "DONE",
        pullRequest: { number: 191 },
        cards: [{ title: "Spec schema" }, { title: "Spec ecran" }],
      },
    })
  })

  it("says agent-os no longer keeps the run of a purged session", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
    replyPage()
    replyNotFound("GET", `/runs/${RUN_1}`)

    const page = await findSyncedDevSpecSession(id)

    expect(page).toMatchObject({ runKept: false, session: { status: "DONE" } })
  })

  it("keeps the thread of a session while agent-os is silent", async () => {
    const id = await seedDevSpecSession({ projectId, runId: RUN_1, status: "DONE" })
    fake.reply("GET", "/runs", { drop: true })
    fake.reply("GET", `/runs/${RUN_1}`, { drop: true })

    const page = await findSyncedDevSpecSession(id)

    expect(page).toMatchObject({ runKept: true, session: { status: "DONE" } })
  })

  it("finds no page for an unknown session", async () => {
    const page = await findSyncedDevSpecSession(devSpecSessionIdSchema.parse("inconnue"))

    expect(page).toBeNull()
  })
})
