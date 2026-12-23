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
import type { DevCardId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { abandonRun, createRun, retryRun, type AgentOsRun } from "@/server/agent-os/client"
import { isRunNotFound, type AgentOsError } from "@/server/agent-os/errors"
import { devCardRunSummarySelect, findDevCard } from "@/server/queries/dev-cards"
import { lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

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
  return (
    read.runUpdatedAt > stored.runUpdatedAt &&
    (stored.status !== read.status ||
      stored.failureReason !== read.failureReason ||
      stored.quotaResetsAt?.getTime() !== read.quotaResetsAt?.getTime())
  )
}

/** Vrai pour un run de carte dont la copie enregistrée est absente ou en retard. */
export function isNewDevRunState(stored: StoredDevRun | undefined, run: AgentOsRun): boolean {
  const read = devRunOf(run)
  return read !== null && hasNews(stored, read)
}

const stateOf = (run: { status: DevRunStatus; abandonedAt: Date | null }) => ({
  status: run.status,
  abandoned: run.abandonedAt !== null,
})

/**
 * Recopie les runs d'une carte et l'avance d'autant, sous son verrou. Rend le statut où la transaction
 * la laisse, `null` pour une carte supprimée.
 */
export function recordCardRuns(
  cardId: DevCardId,
  runs: readonly AgentOsRun[],
): Promise<DevCardStatus | null> {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "DevCard", cardId)
    const card = await tx.devCard.findUnique({
      where: { id: cardId },
      select: { status: true, runs: { select: storedDevRunSelect } },
    })
    if (card === null) return null

    const stored = new Map(card.runs.map((run) => [run.runId, run]))
    const changed = runs
      .flatMap((run) => devRunOf(run) ?? [])
      .filter((read) => hasNews(stored.get(read.runId), read))
    for (const read of changed) {
      await tx.devCardRun.upsert({
        where: { runId: read.runId },
        create: { ...read, cardId },
        update: read,
      })
    }

    // Seul le dernier run créé chez agent-os déplace la carte, quel que soit l'ordre de lecture.
    const latestAt = Math.max(
      ...[...card.runs, ...changed].map(({ runCreatedAt }) => runCreatedAt.getTime()),
    )
    const latest = changed.find(({ runCreatedAt }) => runCreatedAt.getTime() === latestAt)
    if (latest === undefined) return card.status

    const before = stored.get(latest.runId)
    const status = cardStatusAfter(
      {
        type: latest.type,
        before: before ? stateOf(before) : null,
        after: stateOf(latest),
      },
      card.status,
    )
    // Sans écriture inutile : `updatedAt` est la version du formulaire.
    if (status !== card.status) await tx.devCard.update({ where: { id: cardId }, data: { status } })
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
