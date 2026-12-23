import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { toListedTask } from "@/lib/agent-os/run-events"
import { tasksAsOf, toRunTask, type RunTask } from "@/lib/dev/run-progress"
import { devCardIdSchema } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import { listRuns, type AgentOsRun } from "@/server/agent-os/client"
import { agentOsErrorLogFields, type AgentOsError } from "@/server/agent-os/errors"
import { getRunIfKept } from "@/server/agent-os/read-run"
import { findDevCards, type DevCardRow, type TasksByRun } from "@/server/queries/dev-cards"

import {
  isNewDevRunState,
  recordCardRuns,
  settlePurgedRuns,
  storedDevRunSelect,
  type StoredDevRun,
} from "./card-runs"

// Un run ni terminé ni abandonné peut encore repartir : il se relit.
export const UNSETTLED_DEV_RUN = {
  abandonedAt: null,
  status: { not: "DONE" },
} as const satisfies Prisma.DevCardRunWhereInput

const PAGE_SIZE = 100
// Un écran attend cette lecture : passé ce délai, il montre le dernier état connu.
const READ_TIMEOUT_MS = 3_000

type KnownRun = StoredDevRun & { readonly cardId: string }

export interface DevRunsReading {
  readonly stale: boolean
  /** Les tâches des runs non soldés qui en tiennent une liste, par identifiant de run. */
  readonly tasks: TasksByRun
}

export const runTasksOf = ({ todo, status }: AgentOsRun): readonly RunTask[] =>
  tasksAsOf(
    (todo ?? []).map((task) => toRunTask(toListedTask(task))),
    status,
  )

const openTasksOf = (runs: readonly AgentOsRun[]): DevRunsReading["tasks"] =>
  new Map(
    runs.flatMap((run) => {
      if (run.status === "done" || run.abandoned_at !== null) return []
      const tasks = runTasksOf(run)
      return tasks.length > 0 ? [[run.id, tasks] as const] : []
    }),
  )

const staleReading = (
  errors: readonly AgentOsError[],
  tasks: DevRunsReading["tasks"] = new Map(),
): DevRunsReading => {
  logger.warn({ event: "dev_run:sync_unavailable", errors: errors.map(agentOsErrorLogFields) })
  return { stale: true, tasks }
}

// Un run sans carte, d'une carte supprimée ou d'un autre type n'est pas recopié.
async function recordRuns(
  runs: readonly AgentOsRun[],
  known: ReadonlyMap<string, KnownRun>,
): Promise<void> {
  const news = runs.flatMap((run) => {
    const stored = known.get(run.id)
    const cardId = stored?.cardId ?? run.card_id
    return cardId !== null && isNewDevRunState(stored, run) ? [{ cardId, run }] : []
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

/** Recopie l'état des runs de dev : une page d'agent-os, puis un à un les runs suivis qu'elle ne porte plus. */
export async function syncDevRuns(timeoutMs = READ_TIMEOUT_MS): Promise<DevRunsReading> {
  const signal = AbortSignal.timeout(timeoutMs)
  const page = await listRuns({ limit: PAGE_SIZE }, signal)
  if (!page.ok) return staleReading([page.error])

  const listed = page.value.items
  const listedIds = new Set(listed.map(({ id }) => id))
  const stored = await prisma.devCardRun.findMany({
    where: { OR: [{ runId: { in: [...listedIds] } }, UNSETTLED_DEV_RUN] },
    select: { ...storedDevRunSelect, cardId: true },
  })
  const reads = await Promise.all(
    stored
      .filter(({ runId }) => !listedIds.has(runId))
      .map(async ({ runId }) => ({ runId, result: await getRunIfKept(runId, signal) })),
  )

  await settlePurgedRuns(
    reads.flatMap(({ runId, result }) => (result.ok && result.value === null ? [runId] : [])),
  )
  const runs = [
    ...listed,
    ...reads.flatMap(({ result }) => (result.ok && result.value !== null ? [result.value] : [])),
  ]
  await recordRuns(runs, new Map(stored.map((run) => [run.runId, run])))

  const tasks = openTasksOf(runs)
  const errors = reads.flatMap(({ result }) => (result.ok ? [] : [result.error]))
  return errors.length > 0 ? staleReading(errors, tasks) : { stale: false, tasks }
}

/** Les cartes d'un écran, leurs runs relus d'abord. */
export async function findSyncedDevCards(): Promise<DevCardRow[]> {
  const { tasks } = await syncDevRuns()
  return findDevCards({}, tasks)
}
