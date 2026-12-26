import { beforeEach, describe, expect, it, vi } from "vitest"

import type { DevRunStatus, Prisma } from "@/generated/prisma/client"
import { devCardIdSchema, type DevCardId, type DevProjectId } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { specSessionInputSchema } from "@/lib/schemas/dev-spec-session"
import {
  abandonRun,
  createRun,
  getRun,
  listRuns,
  retryRun,
  type AgentOsRun,
} from "@/server/agent-os/client"
import { recordJobRun } from "@/server/crm/job-runs"
import { findActiveRuns } from "@/server/queries/active-runs"
import { findDevCard, findDevCards } from "@/server/queries/dev-cards"
import { lockRow } from "@/server/record-version"
import { ok } from "@/server/result"
import { eventually } from "@/testing/agent-os"
import {
  agentOsRun,
  quickSpecRequest,
  rejected,
  RUN_1,
  RUN_2,
  RUN_3,
  runNotFound,
  unreachable,
} from "@/testing/agent-os-fixtures"
import {
  prisma,
  resetDatabase,
  seedCompanyTarget,
  seedDevCard,
  seedDevCardRun,
  seedDevProject,
  seedDevPullRequest,
  seedDevSpecSession,
  storedCardPullRequest,
  storedDevCard,
} from "@/testing/prisma"
import { pullRequestFact } from "@/testing/pull-requests"

import { abandonCardRun, launchCardRun, retryCardRun } from "./card-runs"
import { deleteDevCard, deleteUnstartedDevCard, updateDevCard } from "./dev-cards"
import { findSyncedDevCards, syncDevRuns } from "./dev-runs"
import { recordPullRequest } from "./pull-requests"
import { launchSpecSession } from "./spec-sessions"

vi.mock("@/lib/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }))
vi.mock("@/server/agent-os/client", () => ({
  AGENT_OS_TIMEOUT_MS: 10_000,
  abandonRun: vi.fn(),
  createRun: vi.fn(),
  getRun: vi.fn(),
  listRuns: vi.fn(),
  retryRun: vi.fn(),
}))

type TransactionWork = (tx: Prisma.TransactionClient) => Promise<unknown>

const REPO = "acme/agent-veille"
const EARLIER = "2027-01-04T09:00:00Z"
const BETWEEN = "2027-01-04T18:00:00Z"
const LATER = "2027-01-05T09:00:00Z"

let projectId: DevProjectId

beforeEach(async () => {
  await resetDatabase(["DevProject", "Company", "CrmJobRun"])
  projectId = await seedDevProject({ repo: REPO })
  vi.mocked(listRuns).mockResolvedValue(listing())
  vi.mocked(getRun).mockResolvedValue(unreachable())
})

const implementation: AgentOsRun["request"] = {
  type: "implementation",
  repo: REPO,
  feature_slug: "alertes",
  subproject: "01",
}

const devRun = (cardId: string, overrides: Partial<AgentOsRun> = {}): AgentOsRun =>
  agentOsRun({
    id: RUN_1,
    worker: "dev",
    card_id: cardId,
    request: implementation,
    created_at: EARLIER,
    updated_at: LATER,
    ...overrides,
  })

const listing = (...items: AgentOsRun[]) => ok({ items, next_before: null })

const seedCard = (data: Partial<Parameters<typeof seedDevCard>[0]> = {}) =>
  seedDevCard({ projectId, subproject: "alertes/01-schema", status: "PRET", ...data })

const seedRun = (cardId: string, data: Partial<Parameters<typeof seedDevCardRun>[0]> = {}) =>
  seedDevCardRun({ cardId, runId: RUN_1, ...data })

const statusOf = async (id: string) => (await storedDevCard(id)).status

const storedRun = (runId: string = RUN_1) =>
  prisma.devCardRun.findUniqueOrThrow({ where: { runId } })

// Des connexions de la base attendent un verrou : les écritures lancées sont arrêtées dessus.
const untilAWriteWaits = (writes = 1) =>
  eventually(async () => {
    const [{ waiting }] = await prisma.$queryRaw<[{ waiting: number }]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`
    expect(waiting).toBeGreaterThanOrEqual(writes)
  })

describe("launchCardRun", () => {
  it("records the run and starts the card in one transaction", async () => {
    const id = await seedCard()
    vi.mocked(createRun).mockResolvedValue(
      ok({ run: devRun(id, { status: "queued" }), created: true }),
    )

    const result = await launchCardRun(id, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(createRun).toHaveBeenCalledWith(implementation, "key-1", id)
    expect(await storedRun()).toMatchObject({
      cardId: id,
      type: "IMPLEMENTATION",
      branch: "feat/alertes",
      status: "QUEUED",
      runCreatedAt: new Date(EARLIER),
    })
    expect(await statusOf(id)).toBe("EN_COURS")
  })

  it.each([
    {
      kind: "a correction",
      card: {
        subproject: null,
        sentryIssue: "ACME-WEB-16",
        title: "Alerte envoyée deux fois",
      },
      request: {
        type: "correction",
        repo: REPO,
        slug: "alerte-envoyee-deux-fois",
        refs: [{ kind: "sentry_issue", short_id: "ACME-WEB-16" }],
      },
      status: "EN_COURS",
    },
    {
      kind: "the closing of the feature",
      card: { status: "EN_REVUE" },
      request: { type: "finalize", repo: REPO, feature_slug: "alertes" },
      status: "EN_REVUE",
    },
  ] as const)("asks for $kind", async ({ card, request, status }) => {
    const id = await seedCard(card)
    const answered = request.type === "correction" ? { ...request, refs: [] } : request
    vi.mocked(createRun).mockResolvedValue(
      ok({ run: devRun(id, { request: answered, status: "queued" }), created: true }),
    )

    await launchCardRun(id, "key-1")

    expect(createRun).toHaveBeenCalledWith(request, "key-1", id)
    expect(await statusOf(id)).toBe(status)
  })

  it("writes nothing when agent-os refuses", async () => {
    const id = await seedCard()
    vi.mocked(createRun).mockResolvedValue(rejected("branch_busy", 409))

    const result = await launchCardRun(id, "key-1")

    expect(result).toMatchObject({
      ok: false,
      error: { code: "agent_os", error: { reason: "branch_busy" } },
    })
    expect(await prisma.devCardRun.count()).toBe(0)
    expect(await statusOf(id)).toBe("PRET")
  })

  it("records the run found again by the same key after a lost write", async () => {
    const id = await seedCard()
    vi.mocked(createRun)
      .mockResolvedValueOnce(ok({ run: devRun(id), created: true }))
      .mockResolvedValueOnce(ok({ run: devRun(id), created: false }))
    const transaction = prisma.$transaction.bind(prisma)
    const write = vi.spyOn(prisma, "$transaction").mockImplementationOnce((work: TransactionWork) =>
      // L'écriture se fait puis se perd, au moment de valider.
      transaction(async (tx) => {
        await work(tx)
        throw new Error("write lost")
      }),
    )
    await expect(launchCardRun(id, "key-1")).rejects.toThrow("write lost")
    write.mockRestore()
    expect(await prisma.devCardRun.count()).toBe(0)

    const result = await launchCardRun(id, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(vi.mocked(createRun).mock.calls.map(([, key]) => key)).toEqual(["key-1", "key-1"])
    expect((await storedRun()).cardId).toBe(id)
    expect(await statusOf(id)).toBe("EN_COURS")
  })

  it.each([
    {
      answer: "a run abandoned since",
      first: ok({
        run: devRun("unknown", { status: "failed", abandoned_at: LATER }),
        created: false,
      }),
    },
    { answer: "a conflict with another request", first: rejected("idempotency_conflict", 409) },
  ])("starts another run when its key brings back $answer", async ({ first }) => {
    const id = await seedCard()
    vi.mocked(createRun)
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(ok({ run: devRun(id, { status: "queued" }), created: true }))

    const result = await launchCardRun(id, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    const [replayed, renewed] = vi.mocked(createRun).mock.calls
    expect(replayed).toEqual([implementation, "key-1", id])
    expect(renewed).toEqual([implementation, expect.not.stringMatching("key-1"), id])
    expect(await statusOf(id)).toBe("EN_COURS")
  })

  it.each([
    { refusal: { code: "not_found" }, card: null },
    { refusal: { code: "blocked", reason: "no_repo" }, card: { repo: null } },
    { refusal: { code: "nothing_to_launch" }, card: { status: "FAIT" } },
  ] as const)("refuses with $refusal.code without calling agent-os", async ({ refusal, card }) => {
    const owner = card && "repo" in card ? await seedDevProject({ name: "Sans dépôt" }) : projectId
    const id =
      card === null
        ? devCardIdSchema.parse("unknown")
        : await seedCard({ projectId: owner, status: "status" in card ? card.status : "PRET" })

    const result = await launchCardRun(id, "key-1")

    expect(result).toEqual({ ok: false, error: refusal })
    expect(createRun).not.toHaveBeenCalled()
  })

  it("refuses a card whose spec is not merged without calling agent-os", async () => {
    const { id: pullRequestId } = await seedDevPullRequest({ projectId, state: "OPEN" })
    const specSessionId = await seedDevSpecSession({ projectId, status: "DONE", pullRequestId })
    const id = await seedCard({ status: "BACKLOG", specSessionId })

    const result = await launchCardRun(id, "key-1")

    expect(result).toEqual({ ok: false, error: { code: "blocked", reason: "spec_not_merged" } })
    expect(createRun).not.toHaveBeenCalled()
  })

  it.each(["FAILED", "INTERRUPTED"] as const)(
    "starts no run over a %s one still to settle",
    async (status) => {
      const id = await seedCard({ status: "EN_COURS" })
      await seedRun(id, { status })

      const result = await launchCardRun(id, "key-1")

      expect(result).toEqual({ ok: false, error: { code: "nothing_to_launch" } })
      expect(createRun).not.toHaveBeenCalled()
    },
  )
})

describe("a card a spec session works on", () => {
  const sessionRead = (status: "running" | "done") =>
    ok(
      agentOsRun({
        id: RUN_2,
        worker: "dev",
        request: { ...quickSpecRequest, sources: [] },
        status,
      }),
    )

  it.each([
    { start: "launch", act: (id: DevCardId) => launchCardRun(id, "key-1") },
    { start: "relaunch", act: retryCardRun },
  ])("refuses a run while a session of its card works, at its $start", async ({ act }) => {
    const id = await seedCard()
    await seedRun(id, { status: "FAILED", abandonedAt: new Date(LATER) })
    await seedDevSpecSession({ projectId, cardId: id, runId: RUN_2, status: "FAILED" })
    vi.mocked(getRun).mockResolvedValue(sessionRead("running"))

    const result = await act(id)

    expect(result).toEqual({ ok: false, error: { code: "card_busy", by: "session" } })
    expect(createRun).not.toHaveBeenCalled()
    expect(retryRun).not.toHaveBeenCalled()
  })

  it("launches a run once the session of the card has finished at agent-os", async () => {
    const id = await seedCard()
    await seedDevSpecSession({ projectId, cardId: id, runId: RUN_2, status: "FAILED" })
    vi.mocked(getRun).mockResolvedValue(sessionRead("done"))
    vi.mocked(createRun).mockResolvedValue(ok({ run: devRun(id), created: true }))

    const result = await launchCardRun(id, "key-1")

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
  })

  it("never starts a run and a session together", async () => {
    const id = await seedCard()
    const sessionStarted = agentOsRun({
      id: RUN_2,
      worker: "dev",
      request: { ...quickSpecRequest, sources: [] },
    })
    vi.mocked(createRun).mockImplementation((request) =>
      Promise.resolve(
        ok({
          run: request.type === "quick_spec" ? sessionStarted : devRun(id),
          created: true,
        }),
      ),
    )
    vi.mocked(getRun).mockImplementation((runId) =>
      Promise.resolve(ok(runId === RUN_1 ? devRun(id) : sessionStarted)),
    )
    const input = specSessionInputSchema.parse({
      type: "SPEC_RAPIDE",
      projectId,
      feature: "Alertes",
      newFeature: "false",
      title: "Alerte envoyée deux fois",
      instructions: "Une même alerte part deux fois.",
      cardId: id,
    })

    const results = await Promise.all([
      launchCardRun(id, "key-1"),
      launchSpecSession(input, "key-2"),
    ])

    expect(createRun).toHaveBeenCalledTimes(1)
    expect(results.flatMap((result) => (result.ok ? [] : [result.error.code]))).toEqual([
      "card_busy",
    ])
  })
})

describe("retryCardRun", () => {
  it("restarts the last run of the card, which starts again", async () => {
    const id = await seedCard()
    await seedRun(id, { status: "FAILED", failureReason: "session_error" })
    vi.mocked(retryRun).mockResolvedValue(ok(devRun(id, { status: "queued" })))

    const result = await retryCardRun(id)

    expect(result).toEqual({ ok: true, value: { runId: RUN_1 } })
    expect(retryRun).toHaveBeenCalledWith(RUN_1)
    expect(await storedRun()).toMatchObject({ status: "QUEUED", failureReason: null })
    expect(await statusOf(id)).toBe("EN_COURS")
  })

  it("writes nothing when agent-os refuses", async () => {
    const id = await seedCard()
    await seedRun(id, { status: "FAILED" })
    vi.mocked(retryRun).mockResolvedValue(rejected("not_retryable", 409))

    const result = await retryCardRun(id)

    expect(result).toMatchObject({ ok: false, error: { code: "agent_os" } })
    expect((await storedRun()).status).toBe("FAILED")
  })
})

describe("abandonCardRun", () => {
  it("sends the card back to ready when its run is abandoned", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id, { status: "FAILED" })
    vi.mocked(abandonRun).mockResolvedValue(
      ok(devRun(id, { status: "failed", abandoned_at: LATER, updated_at: EARLIER })),
    )

    const result = await abandonCardRun(id)

    expect(result).toEqual({ ok: true, value: { runId: RUN_1, cardStatus: "PRET" } })
    expect(abandonRun).toHaveBeenCalledWith(RUN_1)
    expect((await storedRun()).abandonedAt).toEqual(new Date(LATER))
    expect(await statusOf(id)).toBe("PRET")
  })

  it("settles a run agent-os has purged and lets the card start again", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id, { status: "FAILED" })
    vi.mocked(abandonRun).mockResolvedValue(runNotFound())

    const result = await abandonCardRun(id)

    expect(result).toEqual({ ok: true, value: { runId: RUN_1, cardStatus: "EN_COURS" } })
    expect((await storedRun()).abandonedAt).not.toBeNull()
    expect(await findDevCard(id)).toMatchObject({
      status: "EN_COURS",
      run: null,
      launch: { kind: "implementation" },
    })
  })
})

describe.each([
  { action: "retryCardRun", act: retryCardRun },
  { action: "abandonCardRun", act: abandonCardRun },
])("$action without a run to act on", ({ act }) => {
  it("leaves agent-os alone", async () => {
    const id = await seedCard()
    await seedRun(id, { status: "FAILED", abandonedAt: new Date(LATER) })

    const result = await act(id)

    expect(result).toEqual({ ok: false, error: { code: "nothing_to_launch" } })
    expect(retryRun).not.toHaveBeenCalled()
    expect(abandonRun).not.toHaveBeenCalled()
  })
})

describe("syncDevRuns", () => {
  it("moves a card to review once its run is read as done, and only once", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done" })))
    await syncDevRuns()
    const moved = await storedDevCard(id)
    const recorded = await storedRun()

    const reading = await syncDevRuns()

    expect(reading).toEqual({ stale: false, tasks: new Map() })
    expect(moved.status).toBe("EN_REVUE")
    expect((await storedDevCard(id)).updatedAt).toEqual(moved.updatedAt)
    expect((await storedRun()).updatedAt).toEqual(recorded.updatedAt)
  })

  it("advances a card once under two readings at the same time", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done" })))

    const readings = await Promise.all([syncDevRuns(), syncDevRuns()])

    expect(readings.map(({ stale }) => stale)).toEqual([false, false])
    expect(await statusOf(id)).toBe("EN_REVUE")
  })

  it.each([
    { moment: "during the run", stored: "RUNNING", moved: "BACKLOG" },
    { moment: "after the run", stored: "DONE", moved: "EN_COURS" },
  ] as const)("keeps a card moved by hand $moment", async ({ stored, moved }) => {
    const id = await seedCard({ status: moved })
    await seedRun(id, { status: stored })
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done" })))

    await syncDevRuns()

    expect(await statusOf(id)).toBe(moved)
  })

  it("picks up a failed run restarted outside the admin", async () => {
    const id = await seedCard()
    await seedRun(id, { status: "FAILED", failureReason: "session_error" })
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "running" })))

    await syncDevRuns()

    expect(await storedRun()).toMatchObject({ status: "RUNNING", failureReason: null })
    expect(await statusOf(id)).toBe("EN_COURS")
  })

  it("ignores a run without card and a run of a deleted card", async () => {
    const id = await seedCard()
    vi.mocked(listRuns).mockResolvedValue(
      listing(
        devRun(id, { card_id: null }),
        devRun("deleted-card", { id: RUN_2 }),
        devRun(id, { id: RUN_3, request: { type: "enrich_company", company_id: "c-1" } }),
      ),
    )

    const reading = await syncDevRuns()

    expect(reading).toEqual({ stale: false, tasks: new Map() })
    expect(await prisma.devCardRun.count()).toBe(0)
    expect(await statusOf(id)).toBe("PRET")
  })

  it("records the branch of a run first seen by a reading", async () => {
    const id = await seedCard({ subproject: null, sentryIssue: "ACME-WEB-16" })
    vi.mocked(listRuns).mockResolvedValue(
      listing(
        devRun(id, {
          request: { type: "correction", repo: REPO, slug: "alerte-en-double", refs: [] },
        }),
      ),
    )

    await syncDevRuns()

    expect(await storedRun()).toMatchObject({
      type: "CORRECTION",
      branch: "fix/alerte-en-double",
    })
  })

  it.each([
    { newest: "running", expected: "EN_COURS" },
    { newest: "failed", expected: "PRET" },
  ] as const)(
    "keeps the newest run as the latest when two are first read together, the newest $newest",
    async ({ newest, expected }) => {
      const id = await seedCard()
      vi.mocked(listRuns).mockResolvedValue(
        listing(
          devRun(id, { id: RUN_2, status: newest, created_at: LATER }),
          devRun(id, { status: "done" }),
        ),
      )

      await syncDevRuns()

      expect(await prisma.devCardRun.count()).toBe(2)
      expect(await statusOf(id)).toBe(expected)
    },
  )

  it("does not move a card on a run older than one already recorded", async () => {
    const id = await seedCard()
    await seedRun(id, { runId: RUN_2, status: "FAILED", runCreatedAt: new Date(LATER) })
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done" })))
    vi.mocked(getRun).mockResolvedValue(
      ok(devRun(id, { id: RUN_2, status: "failed", created_at: LATER })),
    )

    await syncDevRuns()

    expect(await statusOf(id)).toBe("PRET")
  })

  it("reads alone a followed run missing from the page", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    await seedRun(id, { runId: RUN_2, status: "DONE" })
    await seedRun(id, { runId: RUN_3, status: "FAILED", abandonedAt: new Date(LATER) })
    vi.mocked(getRun).mockResolvedValue(ok(devRun(id, { status: "done" })))

    const reading = await syncDevRuns()

    const [, pageSignal] = vi.mocked(listRuns).mock.calls[0] ?? []
    expect(reading).toEqual({ stale: false, tasks: new Map() })
    expect(listRuns).toHaveBeenCalledWith({ limit: 100 }, expect.any(AbortSignal))
    expect(vi.mocked(getRun).mock.calls).toEqual([[RUN_1, pageSignal]])
    expect((await storedRun()).status).toBe("DONE")
  })

  it("keeps the last known state when agent-os is unreachable", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(unreachable())

    const reading = await syncDevRuns()

    expect(reading).toEqual({ stale: true, tasks: new Map() })
    expect((await storedRun()).status).toBe("RUNNING")
    expect(await statusOf(id)).toBe("EN_COURS")
    expect(logger.warn).toHaveBeenCalledWith({
      event: "dev_run:sync_unavailable",
      errors: [{ code: "unreachable" }],
    })
  })

  it("records what it could read when a followed run does not answer", async () => {
    const followed = await seedCard({ status: "EN_COURS" })
    await seedRun(followed)
    const listed = await seedCard({ subproject: "alertes/02-envoi" })
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(listed, { id: RUN_2 })))

    const reading = await syncDevRuns()

    expect(reading).toEqual({ stale: true, tasks: new Map() })
    expect((await storedRun()).status).toBe("RUNNING")
    expect(await statusOf(listed)).toBe("EN_COURS")
  })

  it("does not go back to a state read before one it had already seen again", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id, { runUpdatedAt: new Date(EARLIER) })
    vi.mocked(listRuns)
      .mockResolvedValueOnce(listing(devRun(id, { updated_at: LATER })))
      .mockResolvedValueOnce(listing(devRun(id, { status: "waiting", updated_at: BETWEEN })))

    await syncDevRuns()
    await syncDevRuns()

    expect((await storedRun()).status).toBe("RUNNING")
  })

  it("settles a run agent-os has purged without moving its card", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(getRun).mockResolvedValue(runNotFound())

    const reading = await syncDevRuns()

    expect(reading).toEqual({ stale: false, tasks: new Map() })
    expect((await storedRun()).abandonedAt).not.toBeNull()
    expect(await statusOf(id)).toBe("EN_COURS")
  })

  it.each([
    { abandon: "made outside the admin", stored: {}, read: {} },
    {
      abandon: "that left the update date unchanged",
      stored: { runUpdatedAt: new Date(EARLIER) },
      read: { updated_at: EARLIER },
    },
  ])("sends the card back to ready on an abandon $abandon", async ({ stored, read }) => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id, { status: "FAILED", ...stored })
    vi.mocked(listRuns).mockResolvedValue(
      listing(devRun(id, { status: "failed", abandoned_at: LATER, ...read })),
    )

    await syncDevRuns()

    expect((await storedRun()).abandonedAt).toEqual(new Date(LATER))
    expect(await statusOf(id)).toBe("PRET")
  })

  it.each([
    { seen: "done", stored: "DONE", card: "FAIT", older: "running" },
    { seen: "restarted", stored: "QUEUED", card: "EN_COURS", older: "failed" },
  ] as const)(
    "ignores an older reading of a run already seen $seen",
    async ({ stored, card, older }) => {
      const id = await seedCard({ status: card })
      await seedRun(id, { status: stored, runUpdatedAt: new Date(LATER) })
      vi.mocked(listRuns).mockResolvedValue(
        listing(devRun(id, { status: older, updated_at: EARLIER })),
      )
      const before = await storedRun()

      await syncDevRuns()

      expect(await storedRun()).toEqual(before)
      expect(await statusOf(id)).toBe(card)
    },
  )

  it("leaves the form version of a card alone when its run fails", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "failed" })))
    const before = await storedDevCard(id)

    await syncDevRuns()

    expect((await storedRun()).status).toBe("FAILED")
    expect((await storedDevCard(id)).updatedAt).toEqual(before.updatedAt)
  })

  it("keeps a move made by hand while a reading waits for the card", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done" })))

    const { reading } = await prisma.$transaction(async (tx) => {
      await lockRow(tx, "DevCard", id)
      const waiting = syncDevRuns()
      await untilAWriteWaits()
      await tx.devCard.update({ where: { id }, data: { status: "BACKLOG" } })
      return { reading: waiting }
    })
    await reading

    expect((await storedRun()).status).toBe("DONE")
    expect(await statusOf(id)).toBe("BACKLOG")
  })

  it("gives the tasks of a run still open, none once it is done", async () => {
    const open = await seedCard()
    const done = await seedCard({ subproject: "alertes/02-envoi" })
    const failed = await seedCard({ subproject: "alertes/03-suivi" })
    const todo: AgentOsRun["todo"] = [
      { label: "Task 1", status: "completed", started_at: EARLIER, finished_at: LATER },
      { label: "Task 2", status: "in_progress", started_at: LATER, finished_at: null },
    ]
    vi.mocked(listRuns).mockResolvedValue(
      listing(
        devRun(open, { todo }),
        devRun(done, { id: RUN_2, status: "done", todo }),
        devRun(failed, { id: RUN_3, status: "failed", todo }),
      ),
    )

    const { tasks } = await syncDevRuns()

    const first = { label: "Task 1", state: "done", durationMs: 86_400_000 }
    expect(tasks).toEqual(
      new Map([
        [RUN_1, [first, { label: "Task 2", state: "running", durationMs: null }]],
        [RUN_3, [first, { label: "Task 2", state: "error", durationMs: null }]],
      ]),
    )
  })

  it("does not revive an abandoned run from a later reading", async () => {
    const id = await seedCard()
    await seedRun(id, { status: "FAILED", abandonedAt: new Date(LATER) })
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "failed" })))

    await syncDevRuns()

    expect((await storedRun()).abandonedAt).toEqual(new Date(LATER))
  })
})

describe("the pull request of a finished run", () => {
  const PR_URL = `https://github.com/${REPO}/pull/148`
  const merge = () => pullRequestFact({ state: "MERGED", eventAt: new Date(BETWEEN) })

  it("links the pull request a finished run returns", async () => {
    const id = await seedCard({
      subproject: null,
      sentryIssue: "ACME-WEB-16",
      status: "EN_COURS",
    })
    const other = await seedCard({ subproject: null, status: "EN_COURS" })
    const request: AgentOsRun["request"] = {
      type: "correction",
      repo: REPO,
      slug: "alerte",
      refs: [],
    }
    await seedRun(id, { type: "CORRECTION", branch: "fix/alerte" })
    vi.mocked(listRuns).mockResolvedValue(
      listing(devRun(id, { request, status: "done", pr_url: PR_URL })),
    )

    await syncDevRuns()

    expect(await storedCardPullRequest(id)).toEqual({ status: "EN_REVUE", pullRequest: "148 OPEN" })
    expect(await storedCardPullRequest(other)).toEqual({ status: "EN_COURS", pullRequest: null })
  })

  it("links the pull request of a closing to every card of the feature", async () => {
    const ids = [
      await seedCard({ status: "EN_REVUE" }),
      await seedCard({ subproject: "alertes/02-envoi", status: "EN_REVUE" }),
    ]
    const request = { type: "finalize", repo: REPO, feature_slug: "alertes" } as const
    vi.mocked(listRuns).mockResolvedValue(
      listing(devRun(ids[0] ?? "", { request, status: "done", pr_url: PR_URL })),
    )

    await syncDevRuns()

    expect(await Promise.all(ids.map(storedCardPullRequest))).toEqual([
      { status: "EN_REVUE", pullRequest: "148 OPEN" },
      { status: "EN_REVUE", pullRequest: "148 OPEN" },
    ])
  })

  // Le merge peut précéder la fin du run : GitHub le renvoie alors à la main, après la lecture du run.
  it.each([
    { first: "the run", order: ["run", "merge"] },
    { first: "the merge", order: ["merge", "run"] },
  ] as const)("ends in the same state when $first is read first", async ({ order }) => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(
      listing(devRun(id, { status: "done", pr_url: PR_URL, updated_at: LATER })),
    )
    const reads = {
      run: () => syncDevRuns(),
      merge: () => recordPullRequest(merge()),
    }

    for (const read of order) await reads[read]()

    expect(await storedCardPullRequest(id)).toEqual({ status: "FAIT", pullRequest: "148 MERGED" })
  })

  it("ends in the same state when the run and the merge wait for the same project", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done", pr_url: PR_URL })))

    // Le projet tenu arrête les deux écritures sur le même verrou : elles repartent ensemble.
    const writes = await prisma.$transaction(async (tx) => {
      await lockRow(tx, "DevProject", projectId)
      const started = [syncDevRuns(), recordPullRequest(merge())]
      await untilAWriteWaits(2)
      return { started }
    })
    await Promise.all(writes.started)

    expect(await storedCardPullRequest(id)).toEqual({ status: "FAIT", pullRequest: "148 MERGED" })
  })

  it("links the pull request of a finished run that a newer one follows", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id, { runId: RUN_2, runCreatedAt: new Date(LATER) })
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done", pr_url: PR_URL })))

    await syncDevRuns()

    expect((await storedCardPullRequest(id)).pullRequest).toBe("148 OPEN")
  })

  it("ignores the pull request of a repository its project left", async () => {
    const id = await seedCard({ status: "EN_COURS" })
    await seedRun(id)
    await prisma.devProject.update({ where: { id: projectId }, data: { repo: "acme/tri" } })
    const heir = await seedDevProject({ name: "Reprise", repo: REPO })
    const elsewhere = await seedCard({ projectId: heir, status: "EN_COURS" })
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done", pr_url: PR_URL })))

    await syncDevRuns()

    expect(await storedCardPullRequest(id)).toEqual({ status: "EN_REVUE", pullRequest: null })
    expect(await storedCardPullRequest(elsewhere)).toEqual({
      status: "EN_COURS",
      pullRequest: null,
    })
  })

  it("does not reopen a merged pull request when a later run ends", async () => {
    const { id: pullRequestId } = await seedDevPullRequest({ projectId, state: "MERGED" })
    const done = await seedCard({ status: "FAIT", pullRequestId })
    const started = await seedCard({ subproject: "alertes/02-envoi", status: "EN_COURS" })
    await seedRun(done)
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(done, { status: "done", pr_url: PR_URL })))

    await syncDevRuns()

    expect(await storedCardPullRequest(done)).toEqual({ status: "FAIT", pullRequest: "148 MERGED" })
    expect(await storedCardPullRequest(started)).toEqual({ status: "EN_COURS", pullRequest: null })
  })

  it("links a card to the open pull request its run went on with", async () => {
    await seedDevPullRequest({ projectId })
    const id = await seedCard({ status: "EN_COURS" })
    const byHand = await seedCard({ subproject: "alertes/02-envoi", status: "EN_COURS" })
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(listing(devRun(id, { status: "done", pr_url: PR_URL })))

    await syncDevRuns()

    expect(await storedCardPullRequest(id)).toEqual({ status: "EN_REVUE", pullRequest: "148 OPEN" })
    expect((await storedCardPullRequest(byHand)).status).toBe("EN_COURS")
  })
})

describe("findSyncedDevCards", () => {
  const todo: AgentOsRun["todo"] = [
    { label: "Task 1", status: "completed", started_at: EARLIER, finished_at: LATER },
  ]

  const tasksByCard = (cards: Awaited<ReturnType<typeof findSyncedDevCards>>) =>
    new Map(cards.map(({ id, tasks }) => [id, tasks]))

  it("puts the tasks of an open run on its card, none for a done run or a run without list", async () => {
    const open = await seedCard()
    const done = await seedCard({ subproject: "alertes/02-envoi" })
    const unlisted = await seedCard({ subproject: "alertes/03-suivi" })
    vi.mocked(listRuns).mockResolvedValue(
      listing(
        devRun(open, { todo }),
        devRun(done, { id: RUN_2, status: "done", todo }),
        devRun(unlisted, { id: RUN_3 }),
      ),
    )

    const cards = await findSyncedDevCards()

    expect(tasksByCard(cards)).toEqual(
      new Map([
        [open, [{ label: "Task 1", state: "done", durationMs: 86_400_000 }]],
        [done, null],
        [unlisted, null],
      ]),
    )
  })

  it("shows no tasks on a card whose run could not be read", async () => {
    const id = await seedCard()
    await seedRun(id)
    vi.mocked(listRuns).mockResolvedValue(unreachable())

    const cards = await findSyncedDevCards()

    expect(tasksByCard(cards)).toEqual(new Map([[id, null]]))
  })
})

describe("findActiveRuns", () => {
  const NOW = new Date("2027-01-06T12:00:00Z")
  const RETRIED = "2027-01-06T09:00:00Z"

  type Read = Awaited<ReturnType<typeof findActiveRuns>>

  const statesOf = (read: Read) =>
    read.ok ? read.value.map(({ runId, status }) => [runId, status]).sort() : read

  const rowOf = (read: Read, runId: string) =>
    read.ok ? read.value.find((run) => run.runId === runId) : undefined

  it("keeps a failed dev run until it is retried or abandoned", async () => {
    const retried = await seedCard()
    const abandoned = await seedCard({ subproject: "alertes/02-envoi" })
    await seedRun(retried, { status: "FAILED" })
    await seedRun(abandoned, { runId: RUN_2, status: "FAILED" })
    const { number } = await storedDevCard(retried)
    const todo: AgentOsRun["todo"] = [
      { label: "Task 1", status: "completed", started_at: EARLIER, finished_at: LATER },
      { label: "Task 2", status: "pending", started_at: null, finished_at: null },
    ]
    vi.mocked(listRuns).mockResolvedValueOnce(
      listing(
        devRun(retried, { status: "failed", todo }),
        devRun(abandoned, { id: RUN_2, status: "failed" }),
      ),
    )
    const before = await findActiveRuns(NOW)
    vi.mocked(listRuns).mockResolvedValueOnce(
      listing(
        devRun(retried, { status: "queued", updated_at: RETRIED }),
        devRun(abandoned, { id: RUN_2, status: "failed", abandoned_at: RETRIED }),
      ),
    )

    const after = await findActiveRuns(NOW)

    expect(statesOf(before)).toEqual([
      [RUN_1, "failed"],
      [RUN_2, "failed"],
    ])
    expect(rowOf(before, RUN_1)).toMatchObject({
      kind: "dev",
      type: "IMPLEMENTATION",
      createdAt: new Date("2027-01-04T09:00:00Z"),
      card: {
        id: retried,
        number,
        projectName: "Agent de veille",
        repo: REPO,
        subproject: "alertes/01-schema",
      },
      progress: { done: 1, running: 0, total: 2 },
    })
    expect(rowOf(before, RUN_2)).toMatchObject({ progress: null })
    expect(statesOf(after)).toEqual([[RUN_1, "queued"]])
  })

  it.each([
    {
      down: "the dev runs",
      page: unreachable(),
      job: ok(agentOsRun({ id: RUN_2, status: "running" })),
    },
    { down: "a job run", page: listing(), job: unreachable() },
  ])("reports agent-os unavailable for both kinds at once, $down down", async ({ page, job }) => {
    const id = await seedCard()
    await seedRun(id)
    await recordJobRun({ runId: RUN_2, job: "ENRICH_COMPANY", target: await seedCompanyTarget() })
    vi.mocked(listRuns).mockResolvedValue(page)
    vi.mocked(getRun).mockImplementation((runId) =>
      Promise.resolve(runId === RUN_2 ? job : ok(devRun(id))),
    )

    const read = await findActiveRuns(NOW)

    expect(read).toEqual({ ok: false, error: { code: "agent_os_unavailable" } })
  })

  it.each(["DONE", "RUNNING"] as const)(
    "leaves out an old failure once a newer run is %s",
    async (newer) => {
      const id = await seedCard()
      await seedRun(id, { status: "FAILED" })
      await seedRun(id, { runId: RUN_2, status: newer, runCreatedAt: new Date(LATER) })
      vi.mocked(listRuns).mockResolvedValue(
        listing(
          devRun(id, { status: "failed" }),
          devRun(id, {
            id: RUN_2,
            status: newer === "DONE" ? "done" : "running",
            created_at: LATER,
          }),
        ),
      )

      const read = await findActiveRuns(NOW)

      expect(read.ok && read.value.map(({ runId }) => runId)).toEqual(
        newer === "DONE" ? [] : [RUN_2],
      )
    },
  )

  it("answers an empty panel when agent-os is down and no run is followed", async () => {
    vi.mocked(listRuns).mockResolvedValue(unreachable())

    const read = await findActiveRuns(NOW)

    expect(read).toEqual({ ok: true, value: [] })
  })
})

describe("a card engaged by a run", () => {
  const SETTLED_RUNS = [
    { state: "done", run: { status: "DONE" } },
    { state: "abandoned", run: { status: "FAILED", abandonedAt: new Date(LATER) } },
  ] as const

  it.each([
    { field: "project", patch: async () => ({ projectId: await seedDevProject({ name: "Tri" }) }) },
    { field: "sub-project", patch: () => Promise.resolve({ subproject: "alertes/02-envoi" }) },
    { field: "Sentry issue", patch: () => Promise.resolve({ sentryIssue: "ACME-WEB-16" }) },
  ])("refuses to change the $field while a run is not settled", async ({ patch }) => {
    const id = await seedCard()
    await seedRun(id, { status: "FAILED" })
    const before = await storedDevCard(id)

    const result = await updateDevCard(id, await patch())

    expect(result).toEqual({ ok: false, error: { code: "run_not_settled" } })
    expect(await storedDevCard(id)).toEqual(before)
  })

  it("accepts its own references sent back with another field", async () => {
    const id = await seedCard()
    await seedRun(id)

    const result = await updateDevCard(id, {
      projectId,
      subproject: "alertes/01-schema",
      sentryIssue: null,
      priority: "BASSE",
    })

    expect(result.ok).toBe(true)
  })

  it.each(SETTLED_RUNS)("changes the sub-project once its run is $state", async ({ run }) => {
    const id = await seedCard()
    await seedRun(id, run)

    const result = await updateDevCard(id, { subproject: "alertes/02-envoi" })

    expect(result.ok).toBe(true)
  })

  it.each([
    { state: "active", run: { status: "RUNNING" } },
    { state: "failed", run: { status: "FAILED" } },
    { state: "stopped", run: { status: "INTERRUPTED" } },
  ] as const)("refuses to delete a card whose run is $state", async ({ run }) => {
    const id = await seedCard()
    await seedRun(id, run)

    const result = await deleteDevCard(id)

    expect(result).toEqual({ ok: false, error: { code: "run_not_settled" } })
    expect(await prisma.devCard.count()).toBe(1)
  })

  it.each(SETTLED_RUNS)("lets the owner delete a card whose run is $state", async ({ run }) => {
    const id = await seedCard()
    await seedRun(id, run)

    const result = await deleteDevCard(id)

    expect(result).toEqual({ ok: true, value: { id } })
    expect(await prisma.devCardRun.count()).toBe(0)
  })

  // L'ordre d'insertion est inversé : seul `runCreatedAt` désigne le dernier run.
  const seedRunsInTurn = async (cardId: string, older: DevRunStatus, newer: DevRunStatus) => {
    await seedRun(cardId, { runId: RUN_2, status: newer, runCreatedAt: new Date(LATER) })
    await seedRun(cardId, { status: older })
  }

  const HELD_WRITES = [
    {
      write: "change its sub-project",
      act: (id: DevCardId) => updateDevCard(id, { subproject: "alertes/02-envoi" }),
    },
    { write: "delete it", act: (id: DevCardId) => deleteDevCard(id) },
  ]

  it.each(HELD_WRITES)(
    "lets the owner $write once a finished run follows an old failure",
    async ({ act }) => {
      const id = await seedCard()
      await seedRunsInTurn(id, "FAILED", "DONE")

      const result = await act(id)

      expect(result.ok).toBe(true)
    },
  )

  it.each(HELD_WRITES)(
    "does not let the owner $write when the last run failed after a finished one",
    async ({ act }) => {
      const id = await seedCard()
      await seedRunsInTurn(id, "DONE", "FAILED")

      const result = await act(id)

      expect(result).toEqual({ ok: false, error: { code: "run_not_settled" } })
    },
  )

  it("keeps from an agent a card that has a run, even abandoned", async () => {
    const id = await seedCard()
    await seedRun(id, { status: "FAILED", abandonedAt: new Date(LATER) })

    const result = await deleteUnstartedDevCard(id)

    expect(result).toEqual({ ok: false, error: { code: "has_run" } })
    expect(await prisma.devCard.count()).toBe(1)
  })
})

describe("the run and the launch of a card row", () => {
  it("shows the last run that was not abandoned", async () => {
    const id = await seedCard()
    await seedRun(id, { status: "DONE" })
    await seedRun(id, { runId: RUN_2, status: "FAILED", runCreatedAt: new Date(LATER) })
    await seedRun(id, {
      runId: RUN_3,
      abandonedAt: new Date(LATER),
      runCreatedAt: new Date("2027-01-06T09:00:00Z"),
    })

    const card = await findDevCard(id)

    expect(card?.run).toEqual({
      runId: RUN_2,
      type: "IMPLEMENTATION",
      status: "FAILED",
      failureReason: null,
      quotaResetsAt: null,
    })
  })

  const implement = { kind: "implementation", featureSlug: "alertes", subproject: "01" }
  const notMerged = { kind: "blocked", reason: "spec_not_merged" }

  it.each([
    { spec: "an open pull request", state: "OPEN", launch: notMerged },
    { spec: "a closed pull request", state: "CLOSED", launch: notMerged },
    { spec: "a merged pull request", state: "MERGED", launch: implement },
    { spec: "no pull request", state: null, launch: implement },
  ] as const)("reads whether its spec is merged, with $spec", async ({ state, launch }) => {
    const pullRequest = state && (await seedDevPullRequest({ projectId, state }))
    const specSessionId = await seedDevSpecSession({
      projectId,
      status: "DONE",
      pullRequestId: pullRequest?.id,
    })
    const id = await seedCard({ specSessionId, status: "BACKLOG" })

    const card = await findDevCard(id)

    expect(card?.launch).toEqual(launch)
  })

  it.each([
    { sibling: "done", status: "FAIT", launch: { kind: "finalize", featureSlug: "alertes" } },
    { sibling: "not started", status: "PRET", launch: { kind: "none" } },
  ] as const)(
    "judges the closing run on the whole feature, the other card $sibling and filtered out",
    async ({ status, launch }) => {
      await seedCard({ status: "EN_REVUE" })
      await seedCard({ subproject: "alertes/02-envoi", status })
      await seedCard({ subproject: "alertes-mail/01-schema", status: "BACKLOG" })
      const otherId = await seedDevProject({ name: "Tri" })
      await seedCard({ projectId: otherId, subproject: "alertes/02-envoi", status: "BACKLOG" })

      const [card] = await findDevCards({ projectId, status: "EN_REVUE" })

      expect(card?.launch).toEqual(launch)
    },
  )
})
