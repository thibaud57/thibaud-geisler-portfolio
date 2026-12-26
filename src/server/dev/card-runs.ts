import "server-only"

import type { RunCreate } from "@/generated/agent-os/types.gen"
import type { DevCardStatus, DevRunStatus, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import {
  cardRunActions,
  cardRunTargetOf,
  cardStatusAfter,
  type CardBlockReason,
  type CardLaunch,
} from "@/lib/dev/card-runs"
import { dateOrNull } from "@/lib/date-time"
import { devCardIdSchema, devProjectIdSchema, type DevCardId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { retryRun, type AgentOsRun } from "@/server/agent-os/client"
import { createRunOrRenewKey } from "@/server/agent-os/launch-run"
import { abandonRunIfKept } from "@/server/agent-os/read-run"
import { devCardRunSummarySelect, findDevCard } from "@/server/queries/dev-cards"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { whileCardIdle, type CardIdleError } from "./card-idle"
import { lockDevCard } from "./dev-cards"
import { pullRequestFactOf, recordPullRequestIn } from "./pull-requests"
import { devRunStateOf, hasNews } from "./run-state"

export type CardRunError =
  | NotFound
  | { code: "blocked"; reason: CardBlockReason }
  | { code: "nothing_to_launch" }
  | CardIdleError

type CardRunResult<T = object> = DomainResult<{ runId: string } & T, CardRunError>

const storedDevRunSelect = {
  ...devCardRunSummarySelect,
  abandonedAt: true,
  runCreatedAt: true,
  runUpdatedAt: true,
} as const satisfies Prisma.DevCardRunSelect

type StoredDevRun = Prisma.DevCardRunGetPayload<{ select: typeof storedDevRunSelect }>

// La copie d'un run d'agent-os, `null` pour un run qui n'est pas celui d'une carte.
function devRunOf(run: AgentOsRun) {
  const target = cardRunTargetOf(run.request)
  if (target === null) return null

  return {
    runId: run.id,
    ...target,
    ...devRunStateOf(run),
    quotaResetsAt: dateOrNull(run.quota_resets_at),
    runCreatedAt: new Date(run.created_at),
  }
}

type DevRunCopy = NonNullable<ReturnType<typeof devRunOf>>

// Vrai pour un run de carte dont la copie enregistrée est absente ou en retard.
function isNewDevRunState(stored: StoredDevRun | undefined, run: AgentOsRun): boolean {
  const read = devRunOf(run)
  return read !== null && hasNews(stored, read)
}

const stateOf = (run: { status: DevRunStatus; abandonedAt: Date | null }) => ({
  status: run.status,
  abandoned: run.abandonedAt !== null,
})

// Seul le dernier run créé chez agent-os déplace la carte, quel que soit l'ordre de lecture.
function statusAfterRuns(
  card: { status: DevCardStatus; runs: readonly StoredDevRun[] },
  changed: readonly DevRunCopy[],
): DevCardStatus {
  const latestAt = Math.max(
    ...[...card.runs, ...changed].map(({ runCreatedAt }) => runCreatedAt.getTime()),
  )
  const latest = changed.find(({ runCreatedAt }) => runCreatedAt.getTime() === latestAt)
  if (latest === undefined) return card.status

  const before = card.runs.find(({ runId }) => runId === latest.runId)
  return cardStatusAfter(
    { type: latest.type, before: before ? stateOf(before) : null, after: stateOf(latest) },
    card.status,
  )
}

async function recordCardRunsIn(
  tx: Prisma.TransactionClient,
  cardId: DevCardId,
  runs: readonly AgentOsRun[],
): Promise<DevCardStatus | null> {
  await lockDevCard(tx, cardId)
  const card = await tx.devCard.findUnique({
    where: { id: cardId },
    select: {
      status: true,
      project: { select: { id: true, repo: true } },
      runs: { select: storedDevRunSelect },
    },
  })
  if (card === null) return null

  const stored = new Map(card.runs.map((run) => [run.runId, run]))
  const news = runs.flatMap((run) => {
    const read = devRunOf(run)
    return read && hasNews(stored.get(read.runId), read) ? [{ run, read }] : []
  })
  for (const { read } of news) {
    await tx.devCardRun.upsert({
      where: { runId: read.runId },
      create: { ...read, cardId },
      update: read,
    })
  }

  const status = statusAfterRuns(
    card,
    news.map(({ read }) => read),
  )
  // Sans écriture inutile : `updatedAt` est la version du formulaire.
  if (status !== card.status) await tx.devCard.update({ where: { id: cardId }, data: { status } })
  const project = { id: devProjectIdSchema.parse(card.project.id), repo: card.project.repo }
  for (const fact of news.flatMap(({ run, read }) => pullRequestFactOf(run, read.branch) ?? [])) {
    await recordPullRequestIn(tx, project, fact, "run")
  }
  return status
}

/**
 * Recopie les runs d'une carte et l'avance d'autant, sous son verrou, puis enregistre les pull requests qu'ils
 * rendent. Rend le statut où ses runs la mènent, `null` pour une carte supprimée.
 */
export function recordCardRuns(
  cardId: DevCardId,
  runs: readonly AgentOsRun[],
): Promise<DevCardStatus | null> {
  return prisma.$transaction((tx) => recordCardRunsIn(tx, cardId, runs))
}

/** Recopie les runs de cartes d'une lecture. Un run sans carte, d'une carte supprimée ou d'un autre type ne l'est pas. */
export async function recordListedCardRuns(runs: readonly AgentOsRun[]): Promise<void> {
  if (runs.length === 0) return
  const stored = await prisma.devCardRun.findMany({
    where: { runId: { in: runs.map(({ id }) => id) } },
    select: { ...storedDevRunSelect, cardId: true },
  })
  const known = new Map(stored.map((run) => [run.runId, run]))
  const news = runs.flatMap((run) => {
    const copy = known.get(run.id)
    const cardId = copy?.cardId ?? run.card_id
    return cardId !== null && isNewDevRunState(copy, run) ? [{ cardId, run }] : []
  })
  if (news.length === 0) return

  const cards = await prisma.devCard.findMany({
    where: { id: { in: news.map(({ cardId }) => cardId) } },
    select: { id: true },
  })
  const byCard = Map.groupBy(news, ({ cardId }) => cardId)
  for (const { id } of cards) {
    const entries = byCard.get(id) ?? []
    await recordCardRuns(
      devCardIdSchema.parse(id),
      entries.map(({ run }) => run),
    )
  }
}

// Un run purgé par agent-os ne repartira plus : soldé comme abandonné, sa carte reste où elle est.
export async function settlePurgedRuns(runIds: readonly string[]): Promise<void> {
  if (runIds.length === 0) return
  await prisma.devCardRun.updateMany({
    where: { runId: { in: [...runIds] }, abandonedAt: null },
    data: { abandonedAt: new Date() },
  })
}

function requestOf(
  launch: Exclude<CardLaunch, { kind: "blocked" | "none" | "write_spec" }>,
  repo: string,
): RunCreate["request"] {
  switch (launch.kind) {
    case "implementation":
      return {
        type: "implementation",
        repo,
        feature_slug: launch.featureSlug,
        subproject: launch.subproject,
      }
    case "correction":
      return {
        type: "correction",
        repo,
        slug: launch.slug,
        refs: [{ kind: "sentry_issue", short_id: launch.sentryIssue }],
      }
    case "finalize":
      return { type: "finalize", repo, feature_slug: launch.featureSlug }
    default:
      return assertNever(launch)
  }
}

// Sous le verrou que prend aussi une session de sa carte. Une écriture perdue se rattrape : la même clé retrouve le run.
export function launchCardRun(id: DevCardId, idempotencyKey: string): Promise<CardRunResult> {
  return whileCardIdle(id, { blockers: ["session"] }, async (tx): Promise<CardRunResult> => {
    const card = await findDevCard(id)
    if (card === null) return fail({ code: "not_found" })

    const {
      launch,
      project: { repo },
    } = card
    if (launch.kind === "blocked") return fail({ code: "blocked", reason: launch.reason })
    // Sans dépôt, `launch` est déjà bloqué : ce test ne sert qu'au typage.
    if (repo === null) return fail({ code: "blocked", reason: "no_repo" })
    // Un échec à solder resterait caché derrière le nouveau run. Un run actif passe : la même clé le retrouve.
    // La spec d'une carte se lance par une session, jamais par un run de carte.
    if (
      launch.kind === "none" ||
      launch.kind === "write_spec" ||
      cardRunActions(card.run, launch).includes("retry")
    ) {
      return fail({ code: "nothing_to_launch" })
    }

    const created = await createRunOrRenewKey(requestOf(launch, repo), idempotencyKey, id)
    if (!created.ok) return fail({ code: "agent_os", error: created.error })

    const { run } = created.value
    await recordCardRunsIn(tx, id, [run])
    return ok({ runId: run.id })
  })
}

// Relance et abandon visent le dernier run non abandonné de la carte.
async function currentRunIdOf(id: DevCardId): Promise<DomainResult<string, CardRunError>> {
  const card = await findDevCard(id)
  if (card === null) return fail({ code: "not_found" })
  return card.run === null ? fail({ code: "nothing_to_launch" }) : ok(card.run.runId)
}

export function retryCardRun(id: DevCardId): Promise<CardRunResult> {
  return whileCardIdle(id, { blockers: ["session"] }, async (tx): Promise<CardRunResult> => {
    const current = await currentRunIdOf(id)
    if (!current.ok) return current

    const retried = await retryRun(current.value)
    if (!retried.ok) return fail({ code: "agent_os", error: retried.error })

    await recordCardRunsIn(tx, id, [retried.value])
    return ok({ runId: current.value })
  })
}

export async function abandonCardRun(
  id: DevCardId,
): Promise<CardRunResult<{ cardStatus: DevCardStatus }>> {
  const current = await currentRunIdOf(id)
  if (!current.ok) return current

  const abandoned = await abandonRunIfKept(current.value)
  if (!abandoned.ok) return fail({ code: "agent_os", error: abandoned.error })

  const run = abandoned.value
  if (run === null) await settlePurgedRuns([current.value])
  const cardStatus = await recordCardRuns(id, run === null ? [] : [run])
  if (cardStatus === null) return fail({ code: "not_found" })
  return ok({ runId: current.value, cardStatus })
}
