import "server-only"

import type { RunCreate } from "@/generated/agent-os/types.gen"
import type { DevCardStatus, DevRunStatus, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import {
  cardRunActions,
  cardRunTargetOf,
  cardStatusAfter,
  devRunStatusOf,
  type CardLaunch,
} from "@/lib/dev/card-runs"
import { dateOrNull } from "@/lib/date-time"
import { parsePullRequestUrl } from "@/lib/dev/pull-requests"
import type { DevCardId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { abandonRun, createRun, retryRun, type AgentOsRun } from "@/server/agent-os/client"
import { isRunNotFound, type AgentOsError } from "@/server/agent-os/errors"
import { devCardRunSummarySelect, findDevCard } from "@/server/queries/dev-cards"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { lockDevCard } from "./dev-cards"
import { recordPullRequestIn, type PullRequestFact } from "./pull-requests"

export type CardRunError =
  | NotFound
  | { code: "blocked"; reason: "no_repo" }
  | { code: "nothing_to_launch" }
  | { code: "agent_os"; error: AgentOsError }

type CardRunResult<T = object> = DomainResult<{ runId: string } & T, CardRunError>

export const storedDevRunSelect = {
  ...devCardRunSummarySelect,
  abandonedAt: true,
  runCreatedAt: true,
  runUpdatedAt: true,
} as const satisfies Prisma.DevCardRunSelect

export type StoredDevRun = Prisma.DevCardRunGetPayload<{ select: typeof storedDevRunSelect }>

// La copie d'un run d'agent-os, `null` pour un run qui n'est pas celui d'une carte.
function devRunOf(run: AgentOsRun) {
  const target = cardRunTargetOf(run.request)
  if (target === null) return null

  return {
    runId: run.id,
    ...target,
    status: devRunStatusOf(run.status),
    failureReason: run.failure_reason,
    quotaResetsAt: dateOrNull(run.quota_resets_at),
    abandonedAt: dateOrNull(run.abandoned_at),
    runCreatedAt: new Date(run.created_at),
    runUpdatedAt: new Date(run.updated_at),
  }
}

type DevRunCopy = NonNullable<ReturnType<typeof devRunOf>>

const hasNews = (stored: StoredDevRun | undefined, read: DevRunCopy): boolean => {
  if (stored === undefined) return true
  // Un abandon est définitif : plus aucune lecture ne réécrit le run.
  if (stored.abandonedAt !== null) return false
  // agent-os n'avance pas `updated_at` à l'abandon : il passe sans ordre à garantir.
  if (read.abandonedAt !== null) return true
  // Même à état égal : l'heure avance, et une lecture plus ancienne encore en vol ne passe plus.
  return read.runUpdatedAt > stored.runUpdatedAt
}

/** Vrai pour un run de carte dont la copie enregistrée est absente ou en retard. */
export function isNewDevRunState(stored: StoredDevRun | undefined, run: AgentOsRun): boolean {
  const read = devRunOf(run)
  return read !== null && hasNews(stored, read)
}

/** La pull request que rend un run terminé, `null` sans elle. */
function pullRequestFactOf(run: AgentOsRun): PullRequestFact | null {
  const { pr_url: url } = run
  if (url === null || run.status !== "done") return null

  const target = cardRunTargetOf(run.request)
  const pullRequest = parsePullRequestUrl(url)
  if (target === null || pullRequest === null) return null
  return {
    ...pullRequest,
    url,
    branch: target.branch,
    state: "OPEN",
    // Le départ du run, pas sa fin : un merge survenu entre les deux, reçu après cette lecture, passe encore.
    eventAt: new Date(run.created_at),
  }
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

/**
 * Recopie les runs d'une carte et l'avance d'autant, sous son verrou, puis enregistre les pull requests qu'ils
 * rendent. Rend le statut où ses runs la mènent, `null` pour une carte supprimée.
 */
export function recordCardRuns(
  cardId: DevCardId,
  runs: readonly AgentOsRun[],
): Promise<DevCardStatus | null> {
  return prisma.$transaction(async (tx) => {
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
    for (const fact of news.flatMap(({ run }) => pullRequestFactOf(run) ?? [])) {
      await recordPullRequestIn(tx, card.project, fact, "run")
    }
    return status
  })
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
  launch: Exclude<CardLaunch, { kind: "blocked" | "none" }>,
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

// L'appel à agent-os reste hors transaction. Une écriture perdue se rattrape : la même clé retrouve le run.
export async function launchCardRun(id: DevCardId, idempotencyKey: string): Promise<CardRunResult> {
  const card = await findDevCard(id)
  if (card === null) return fail({ code: "not_found" })

  const {
    launch,
    project: { repo },
  } = card
  // Sans dépôt, `launch` est déjà bloqué : le second test ne sert qu'au typage.
  if (launch.kind === "blocked" || repo === null) {
    return fail({ code: "blocked", reason: "no_repo" })
  }
  // Un échec à solder resterait caché derrière le nouveau run. Un run actif passe : la même clé le retrouve.
  if (launch.kind === "none" || cardRunActions(card.run, launch).includes("retry")) {
    return fail({ code: "nothing_to_launch" })
  }

  const created = await createRun(requestOf(launch, repo), idempotencyKey, id)
  if (!created.ok) return fail({ code: "agent_os", error: created.error })

  const { run } = created.value
  await recordCardRuns(id, [run])
  return ok({ runId: run.id })
}

// Relance et abandon visent le dernier run non abandonné de la carte.
async function currentRunIdOf(id: DevCardId): Promise<DomainResult<string, CardRunError>> {
  const card = await findDevCard(id)
  if (card === null) return fail({ code: "not_found" })
  return card.run === null ? fail({ code: "nothing_to_launch" }) : ok(card.run.runId)
}

export async function retryCardRun(id: DevCardId): Promise<CardRunResult> {
  const current = await currentRunIdOf(id)
  if (!current.ok) return current

  const retried = await retryRun(current.value)
  if (!retried.ok) return fail({ code: "agent_os", error: retried.error })

  await recordCardRuns(id, [retried.value])
  return ok({ runId: current.value })
}

export async function abandonCardRun(
  id: DevCardId,
): Promise<CardRunResult<{ cardStatus: DevCardStatus }>> {
  const current = await currentRunIdOf(id)
  if (!current.ok) return current

  const abandoned = await abandonRun(current.value)
  if (!abandoned.ok && !isRunNotFound(abandoned.error)) {
    return fail({ code: "agent_os", error: abandoned.error })
  }

  if (!abandoned.ok) await settlePurgedRuns([current.value])
  const cardStatus = await recordCardRuns(id, abandoned.ok ? [abandoned.value] : [])
  if (cardStatus === null) return fail({ code: "not_found" })
  return ok({ runId: current.value, cardStatus })
}
