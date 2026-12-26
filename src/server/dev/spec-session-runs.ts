import "server-only"

import type { DocumentKind } from "@/generated/agent-os/types.gen"
import type { DevDocument, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { isActiveRun } from "@/lib/dev/card-runs"
import {
  devCardIdSchema,
  devProjectIdSchema,
  devSpecSessionIdSchema,
  type DevCardId,
  type DevProjectId,
  type DevSpecSessionId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { AgentOsRun } from "@/server/agent-os/client"
import { lockRow } from "@/server/record-version"

import { withTrackedProjects } from "./repos"
import { devRunStateOf, hasNews, olderThan, UNSETTLED_DEV_RUN } from "./run-state"
import { settleSpecSession } from "./spec-session-results"

type SessionRequest = Extract<AgentOsRun["request"], { type: "document" | "specs" | "quick_spec" }>

function sessionKindOf(request: SessionRequest) {
  switch (request.type) {
    case "document":
      return {
        type: "DOCUMENT" as const,
        // La base et le contrat ne diffèrent que par la casse : un document de plus d'un seul côté casse au typage.
        document: request.document.toUpperCase() as Uppercase<DocumentKind> satisfies DevDocument,
        slug: null,
      }
    case "specs":
      return { type: "DECOUPAGE" as const, document: null, slug: null }
    case "quick_spec":
      return { type: "SPEC_RAPIDE" as const, document: null, slug: request.slug }
    default:
      return assertNever(request)
  }
}

// La copie d'un run de session, `null` pour un autre run. Une retouche (`parentRunId`) est un tour d'une session déjà là.
function sessionReadOf(run: AgentOsRun) {
  const { request } = run
  if (request.type !== "document" && request.type !== "specs" && request.type !== "quick_spec") {
    return null
  }

  return {
    run,
    repo: request.repo,
    parentRunId: run.parent_run_id,
    row: {
      runId: run.id,
      ...sessionKindOf(request),
      feature: request.feature,
      newFeature: request.new_feature,
      instructions: request.instructions ?? null,
      runCreatedAt: new Date(run.created_at),
    },
    state: devRunStateOf(run),
  }
}

type SessionRead = NonNullable<ReturnType<typeof sessionReadOf>>

/** Ce que seul le formulaire sait d'une session. */
interface SessionForm {
  readonly title?: string | null
  readonly sourceNames: string[]
  readonly cardId?: DevCardId | null
}

const lockedSessionSelect = {
  id: true,
  projectId: true,
  cardId: true,
  type: true,
  runId: true,
  status: true,
  abandonedAt: true,
  runUpdatedAt: true,
} as const satisfies Prisma.DevSpecSessionSelect

const toLockedSession = (
  row: Prisma.DevSpecSessionGetPayload<{ select: typeof lockedSessionSelect }>,
) => ({
  ...row,
  id: devSpecSessionIdSchema.parse(row.id),
  projectId: devProjectIdSchema.parse(row.projectId),
  cardId: row.cardId === null ? null : devCardIdSchema.parse(row.cardId),
})

type LockedSession = ReturnType<typeof toLockedSession>

/**
 * Sous le verrou du projet : la carte d'origine puis la session, l'ordre d'une suppression de carte, qui efface
 * `cardId` sur la session.
 */
async function lockSessionIn(tx: Prisma.TransactionClient, id: string): Promise<LockedSession> {
  const where = { id }
  const { cardId } = await tx.devSpecSession.findUniqueOrThrow({ where, select: { cardId: true } })
  if (cardId !== null) await lockRow(tx, "DevCard", cardId)
  await lockRow(tx, "DevSpecSession", id)
  return toLockedSession(
    await tx.devSpecSession.findUniqueOrThrow({ where, select: lockedSessionSelect }),
  )
}

const latestTurnIn = (tx: Prisma.TransactionClient, sessionId: string) =>
  tx.devSpecTurn.findFirst({
    where: { sessionId, abandonedAt: null },
    orderBy: { runCreatedAt: "desc" },
    select: { runId: true, runCreatedAt: true },
  })

async function openSessionIn(
  tx: Prisma.TransactionClient,
  projectId: DevProjectId,
  { run, row, state }: SessionRead,
  form: SessionForm,
): Promise<DevSpecSessionId> {
  const { runId, runCreatedAt } = row
  const created = await tx.devSpecSession.create({
    data: {
      ...row,
      ...state,
      ...form,
      projectId,
      turns: { create: { runId, runCreatedAt, abandonedAt: state.abandonedAt } },
    },
    select: lockedSessionSelect,
  })
  const session = toLockedSession(created)
  if (state.status === "DONE" && state.abandonedAt === null) {
    await settleSpecSession(tx, session, run)
  }
  return session.id
}

// Un tour abandonné rend la session au précédent, qui était terminé ; le premier la laisse abandonnée.
async function abandonTurnIn(
  tx: Prisma.TransactionClient,
  session: LockedSession,
  runId: string,
  abandoned: Prisma.DevSpecSessionUpdateInput & { readonly abandonedAt: Date },
): Promise<void> {
  await tx.devSpecTurn.update({ where: { runId }, data: { abandonedAt: abandoned.abandonedAt } })
  if (session.runId !== runId) return

  const previous = await latestTurnIn(tx, session.id)
  await tx.devSpecSession.update({
    where: { id: session.id },
    data:
      previous === null
        ? abandoned
        : {
            runId: previous.runId,
            status: "DONE",
            failureReason: null,
            abandonedAt: null,
            // Sa date de mise à jour n'est pas gardée : la prochaine lecture de son run la rend.
            runUpdatedAt: previous.runCreatedAt,
          },
  })
}

async function addTurnIn(
  tx: Prisma.TransactionClient,
  { run, row: { runId, runCreatedAt }, state }: SessionRead,
  parentRunId: string,
): Promise<void> {
  const parent = await tx.devSpecTurn.findUnique({
    where: { runId: parentRunId },
    select: { sessionId: true },
  })
  if (parent === null) return
  const session = await lockSessionIn(tx, parent.sessionId)
  // Une retouche ne suit qu'un tour terminé : prise avant sa fin, elle en perdrait le résultat. La lecture suivante la reprend.
  const unread = session.status !== "DONE" && session.abandonedAt === null
  if (session.runId === parentRunId && unread) return

  const { id: sessionId } = session
  const { abandonedAt } = state
  await tx.devSpecTurn.create({ data: { sessionId, runId, runCreatedAt, abandonedAt } })
  if (abandonedAt !== null) return

  const latest = await latestTurnIn(tx, sessionId)
  if (latest?.runId === runId) {
    await tx.devSpecSession.update({ where: { id: sessionId }, data: { runId, ...state } })
  }
  if (state.status === "DONE") await settleSpecSession(tx, session, run)
}

async function followTurnIn(
  tx: Prisma.TransactionClient,
  sessionId: string,
  { run, row: { runId }, state }: SessionRead,
): Promise<void> {
  const session = await lockSessionIn(tx, sessionId)
  const turn = await tx.devSpecTurn.findUniqueOrThrow({
    where: { runId },
    select: { abandonedAt: true },
  })
  // Un abandon est définitif.
  if (turn.abandonedAt !== null) return
  const { abandonedAt } = state
  if (abandonedAt !== null) {
    await abandonTurnIn(tx, session, runId, { ...state, abandonedAt })
    return
  }
  if (session.runId !== runId) return

  const { count } = await tx.devSpecSession.updateMany({
    where: olderThan(runId, state),
    data: state,
  })
  if (count > 0 && state.status === "DONE" && session.status !== "DONE") {
    await settleSpecSession(tx, session, run)
  }
}

// Sous le verrou du projet, qui range les lectures d'un run, son lancement et le merge de sa pull request.
function recordSessionRead(projectId: DevProjectId, read: SessionRead): Promise<void> {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "DevProject", projectId)
    const turn = await tx.devSpecTurn.findUnique({
      where: { runId: read.row.runId },
      select: { sessionId: true },
    })
    if (turn !== null) await followTurnIn(tx, turn.sessionId, read)
    else if (read.parentRunId !== null) await addTurnIn(tx, read, read.parentRunId)
    // Lancée hors de l'admin : sans ce que seul le formulaire sait.
    else await openSessionIn(tx, projectId, read, { sourceNames: [] })
  })
}

const knownTurnSelect = {
  runId: true,
  abandonedAt: true,
  session: { select: { projectId: true, runId: true, abandonedAt: true, runUpdatedAt: true } },
} as const satisfies Prisma.DevSpecTurnSelect

type KnownTurn = Prisma.DevSpecTurnGetPayload<{ select: typeof knownTurnSelect }>

// Jugé hors transaction : un run qui n'a pas bougé ne prend aucun verrou.
function isNewSessionRead(
  { row: { runId }, parentRunId, state }: SessionRead,
  known: ReadonlyMap<string, KnownTurn>,
  readIds: ReadonlySet<string>,
): boolean {
  const turn = known.get(runId)
  if (turn === undefined) {
    return parentRunId === null || known.has(parentRunId) || readIds.has(parentRunId)
  }
  if (turn.abandonedAt !== null) return false
  // D'un tour que la session ne montre plus, seul l'abandon reste à apprendre.
  return turn.session.runId === runId ? hasNews(turn.session, state) : state.abandonedAt !== null
}

/** Recopie les runs de sessions d'une lecture, retrouvés par leurs tours. */
export async function recordSessionRuns(runs: readonly AgentOsRun[]): Promise<void> {
  const reads = runs
    .flatMap((run) => sessionReadOf(run) ?? [])
    .toSorted((a, b) => a.row.runCreatedAt.getTime() - b.row.runCreatedAt.getTime())
  if (reads.length === 0) return

  const stored = await prisma.devSpecTurn.findMany({
    where: {
      runId: {
        in: reads.flatMap(({ row, parentRunId }) => [
          row.runId,
          ...(parentRunId ? [parentRunId] : []),
        ]),
      },
    },
    select: knownTurnSelect,
  })
  const known = new Map(stored.map((turn) => [turn.runId, turn]))
  const readIds = new Set(reads.map(({ row }) => row.runId))
  const news = reads.filter((read) => isNewSessionRead(read, known, readIds))
  const launchedElsewhere = await withTrackedProjects(
    news.filter(({ row, parentRunId }) => parentRunId === null && !known.has(row.runId)),
  )

  // Le projet de chaque run, une retouche prenant celui du run qu'elle suit.
  const projectIds = new Map([
    ...stored.map(
      ({ runId, session }) => [runId, devProjectIdSchema.parse(session.projectId)] as const,
    ),
    ...launchedElsewhere.map(({ row, projectId }) => [row.runId, projectId] as const),
  ])
  // Un à un, du plus ancien au plus récent : une retouche trouve la session que le run précédent vient d'écrire.
  for (const read of news) {
    const { row, parentRunId } = read
    const projectId = projectIds.get(row.runId) ?? (parentRunId && projectIds.get(parentRunId))
    if (!projectId) continue
    projectIds.set(row.runId, projectId)
    await recordSessionRead(projectId, read)
  }
}

/** Le run d'un lancement : sa session, créée ou complétée de ce que seul le formulaire sait. */
export async function recordLaunchIn(
  tx: Prisma.TransactionClient,
  projectId: DevProjectId,
  run: AgentOsRun,
  form: SessionForm,
): Promise<DevSpecSessionId> {
  const read = sessionReadOf(run)
  if (read === null) throw new Error("agent-os answered a spec session with another type of run")

  await lockRow(tx, "DevProject", projectId)
  // Une lecture a pu rattacher le run avant cette écriture.
  const turn = await tx.devSpecTurn.findUnique({
    where: { runId: run.id },
    select: { sessionId: true },
  })
  if (turn === null) return openSessionIn(tx, projectId, read, form)
  await tx.devSpecSession.update({ where: { id: turn.sessionId }, data: form })
  return devSpecSessionIdSchema.parse(turn.sessionId)
}

// Un run purgé par agent-os ne repartira plus : son tour est soldé comme abandonné.
export async function settlePurgedSessions(runIds: readonly string[]): Promise<void> {
  if (runIds.length === 0) return
  const purged = await prisma.devSpecSession.findMany({
    where: { runId: { in: [...runIds] }, ...UNSETTLED_DEV_RUN },
    select: { id: true, runId: true, projectId: true },
  })
  for (const { id, runId, projectId } of purged) {
    await prisma.$transaction(async (tx) => {
      await lockRow(tx, "DevProject", projectId)
      const session = await lockSessionIn(tx, id)
      // Relu sous les verrous : une lecture simultanée a pu la solder ou la passer au tour suivant.
      if (session.runId !== runId || session.abandonedAt !== null || session.status === "DONE")
        return
      // Son dernier état connu ne bougera plus : en cours, il se lirait comme un run actif.
      const interrupted = isActiveRun(session) ? { status: "INTERRUPTED" as const } : {}
      await abandonTurnIn(tx, session, runId, { ...interrupted, abandonedAt: new Date() })
    })
  }
}
