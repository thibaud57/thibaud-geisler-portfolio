import "server-only"

import { toListedTask } from "@/lib/agent-os/run-events"
import { tasksAsOf, toRunTask, type RunTask } from "@/lib/dev/run-progress"
import {
  devCardIdSchema,
  type DevAuditId,
  type DevProjectId,
  type DevSpecSessionId,
} from "@/lib/ids"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import { listRuns, type AgentOsRun } from "@/server/agent-os/client"
import { agentOsErrorLogFields, type AgentOsError } from "@/server/agent-os/errors"
import { getRunIfKept } from "@/server/agent-os/read-run"
import {
  findDevAudit,
  findDevAuditLists,
  findDevAuditRunId,
  type AuditPageData,
  type DevAuditLists,
} from "@/server/queries/dev-audits"
import { findDevCards, type DevCardRow, type TasksByRun } from "@/server/queries/dev-cards"
import { findProjectActivity, type ProjectActivity } from "@/server/queries/dev-projects"
import {
  findDevSpecSession,
  findDevSpecSessionRunId,
  findDevSpecSessions,
  type DevSpecSessionList,
  type SpecSessionView,
} from "@/server/queries/dev-spec-sessions"

import { recordAuditRuns, settlePurgedAudits, UNSETTLED_DEV_AUDIT } from "./audits"
import {
  isNewDevRunState,
  recordCardRuns,
  settlePurgedRuns,
  storedDevRunSelect,
  type StoredDevRun,
} from "./card-runs"
import { UNSETTLED_DEV_RUN } from "./run-state"
import { recordSessionRuns, settlePurgedSessions } from "./spec-session-runs"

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

/** Recopie les runs de cartes, d'audits et de sessions de specs : une page d'agent-os, puis un à un les runs suivis qu'elle ne porte plus. */
export async function syncDevRuns(timeoutMs = READ_TIMEOUT_MS): Promise<DevRunsReading> {
  const signal = AbortSignal.timeout(timeoutMs)
  const page = await listRuns({ limit: PAGE_SIZE }, signal)
  if (!page.ok) return staleReading([page.error])

  const listed = page.value.items
  const listedIds = new Set(listed.map(({ id }) => id))
  const [stored, audits, sessions] = await Promise.all([
    prisma.devCardRun.findMany({
      where: { OR: [{ runId: { in: [...listedIds] } }, UNSETTLED_DEV_RUN] },
      select: { ...storedDevRunSelect, cardId: true },
    }),
    prisma.devAudit.findMany({ where: UNSETTLED_DEV_AUDIT, select: { runId: true } }),
    prisma.devSpecSession.findMany({ where: UNSETTLED_DEV_RUN, select: { runId: true } }),
  ])
  const reads = await Promise.all(
    [...stored, ...audits, ...sessions]
      .filter(({ runId }) => !listedIds.has(runId))
      .map(async ({ runId }) => ({ runId, result: await getRunIfKept(runId, signal) })),
  )

  const purged = reads.flatMap(({ runId, result }) =>
    result.ok && result.value === null ? [runId] : [],
  )
  await settlePurgedRuns(purged)
  await settlePurgedAudits(purged)
  await settlePurgedSessions(purged)
  const runs = [
    ...listed,
    ...reads.flatMap(({ result }) => (result.ok && result.value !== null ? [result.value] : [])),
  ]
  await recordRuns(runs, new Map(stored.map((run) => [run.runId, run])))
  await recordSessionRuns(runs)
  const unreadFindings = await recordAuditRuns(runs, signal)
  // Hors de `stale` : l'état des runs est connu, et un échec durable figerait tout le panneau des runs.
  if (unreadFindings.length > 0) {
    logger.warn({
      event: "dev_audit:findings_unread",
      errors: unreadFindings.map(agentOsErrorLogFields),
    })
  }

  const tasks = openTasksOf(runs)
  const errors = reads.flatMap(({ result }) => (result.ok ? [] : [result.error]))
  return errors.length > 0 ? staleReading(errors, tasks) : { stale: false, tasks }
}

/** Les cartes d'un écran, leurs runs relus d'abord. */
export async function findSyncedDevCards(): Promise<DevCardRow[]> {
  const { tasks } = await syncDevRuns()
  return findDevCards({}, tasks)
}

/** L'activité d'un projet, les runs relus d'abord. */
export async function findSyncedProjectActivity(id: DevProjectId): Promise<ProjectActivity> {
  const { tasks } = await syncDevRuns()
  return findProjectActivity(id, tasks)
}

/** Les listes des audits et des constats, leurs runs relus d'abord. */
export async function findSyncedDevAuditLists(): Promise<DevAuditLists> {
  const { tasks } = await syncDevRuns()
  return findDevAuditLists(tasks)
}

/** La liste des sessions de specs, leurs runs relus d'abord. */
export async function findSyncedDevSpecSessions(): Promise<DevSpecSessionList> {
  await syncDevRuns()
  return findDevSpecSessions()
}

// Le run d'une fiche, lu en même temps que ceux des écrans : un agent-os muet ne se fait attendre qu'une fois.
async function syncWithRun(
  runId: string,
  timeoutMs: number,
  unreadEvent: "dev_audit:run_unread" | "dev_spec_session:run_unread",
) {
  const [reading, read] = await Promise.all([
    syncDevRuns(timeoutMs),
    getRunIfKept(runId, AbortSignal.timeout(timeoutMs)),
  ])
  if (!read.ok) logger.warn({ event: unreadEvent, error: agentOsErrorLogFields(read.error) })

  const run = read.ok ? read.value : null
  // Illisible n'est pas purgé : seule la réponse qui le dit fait perdre son fil à la fiche.
  return { reading, run, runKept: !read.ok || run !== null }
}

export interface SyncedDevAudit {
  readonly audit: AuditPageData
  /** `false` : agent-os a purgé le run, il n'a plus de fil. */
  readonly runKept: boolean
  /** La liste que tient sa session, `null` sans elle. */
  readonly tasks: readonly RunTask[] | null
}

/** Un audit et ses constats, les runs relus d'abord. Un run fini n'est pas parmi les tâches lues : sa liste se relit sur lui. */
export async function findSyncedDevAudit(
  id: DevAuditId,
  timeoutMs = READ_TIMEOUT_MS,
): Promise<SyncedDevAudit | null> {
  const runId = await findDevAuditRunId(id)
  if (runId === null) return null

  const { reading, run, runKept } = await syncWithRun(runId, timeoutMs, "dev_audit:run_unread")
  const audit = await findDevAudit(id)
  if (audit === null) return null

  const tasks = reading.tasks.get(runId) ?? (run ? runTasksOf(run) : [])
  return { audit, runKept, tasks: tasks.length > 0 ? tasks : null }
}

export interface SyncedDevSpecSession {
  readonly session: SpecSessionView
  /** `false` : agent-os a purgé le run de son dernier tour, l'échange n'est plus lisible. */
  readonly runKept: boolean
}

/** La page d'une session, les runs relus d'abord. */
export async function findSyncedDevSpecSession(
  id: DevSpecSessionId,
  timeoutMs = READ_TIMEOUT_MS,
): Promise<SyncedDevSpecSession | null> {
  const runId = await findDevSpecSessionRunId(id)
  if (runId === null) return null

  const { runKept } = await syncWithRun(runId, timeoutMs, "dev_spec_session:run_unread")
  const session = await findDevSpecSession(id)
  return session && { session, runKept }
}
