import "server-only"

import type { DocumentKind, RunCreate } from "@/generated/agent-os/types.gen"
import type { DevDocument, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { devSlugOf } from "@/lib/dev/slug"
import { composeInstructions } from "@/lib/dev/spec-sessions"
import {
  devCardIdSchema,
  devSpecSessionIdSchema,
  type DevCardId,
  type DevSpecSessionId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { SpecSessionInput } from "@/lib/schemas/dev-spec-session"
import { retryRun, type AgentOsRun } from "@/server/agent-os/client"
import type { AgentOsError } from "@/server/agent-os/errors"
import { LAUNCH_TRANSACTION_TIMEOUT_MS, lockLaunches } from "@/server/agent-os/launch-lock"
import { createRunOrRenewKey } from "@/server/agent-os/launch-run"
import { isAnyRunStillActive } from "@/server/agent-os/read-run"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { withTrackedProjects } from "./repos"
import { devRunStateOf, hasNews, olderThan, UNSETTLED_DEV_RUN } from "./run-state"

type SessionRequest = Extract<AgentOsRun["request"], { type: "document" | "specs" | "quick_spec" }>

function sessionKindOf(request: SessionRequest) {
  switch (request.type) {
    case "document":
      return {
        type: "DOCUMENT" as const,
        // La base et le contrat ne diffèrent que par la casse : un document de plus d'un seul côté casse au typage.
        document: request.document.toUpperCase() as Uppercase<DocumentKind>,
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

// La copie d'un run de session, `null` pour un autre run et pour une retouche, qui appartient à une session déjà là.
function sessionReadOf(run: AgentOsRun) {
  const { request } = run
  if (run.parent_run_id !== null) return null
  if (request.type !== "document" && request.type !== "specs" && request.type !== "quick_spec") {
    return null
  }

  return {
    repo: request.repo,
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

// Une session lancée hors de l'admin sur un dépôt suivi rejoint son projet, sans ce que seul le formulaire sait.
async function attachSessions(reads: readonly SessionRead[]): Promise<void> {
  if (reads.length === 0) return
  const tracked = await withTrackedProjects(reads)
  // `skipDuplicates` : une lecture et un lancement simultanés voient le même run, aucun des deux n'échoue.
  await prisma.devSpecSession.createMany({
    data: tracked.map(({ projectId, row, state }) => ({
      ...row,
      ...state,
      projectId,
      sourceNames: [],
    })),
    skipDuplicates: true,
  })
}

/** Recopie les runs de sessions d'une lecture. */
export async function recordSessionRuns(runs: readonly AgentOsRun[]): Promise<void> {
  const reads = runs.flatMap((run) => sessionReadOf(run) ?? [])
  if (reads.length === 0) return

  const stored = await prisma.devSpecSession.findMany({
    where: { runId: { in: reads.map(({ row }) => row.runId) } },
    select: { runId: true, abandonedAt: true, runUpdatedAt: true },
  })
  const known = new Map(stored.map((session) => [session.runId, session]))
  await attachSessions(reads.filter(({ row }) => !known.has(row.runId)))
  await Promise.all(
    reads.flatMap(({ row: { runId }, state }) => {
      const session = known.get(runId)
      // Le filtre reste : une lecture simultanée a pu écrire depuis.
      return session && hasNews(session, state)
        ? [prisma.devSpecSession.updateMany({ where: olderThan(runId, state), data: state })]
        : []
    }),
  )
}

// Un run purgé par agent-os ne repartira plus : sa session est soldée comme abandonnée, sa carte se libère.
export async function settlePurgedSessions(runIds: readonly string[]): Promise<void> {
  if (runIds.length === 0) return
  await prisma.devSpecSession.updateMany({
    where: { runId: { in: [...runIds] }, ...UNSETTLED_DEV_RUN },
    data: { abandonedAt: new Date() },
  })
}

export type SpecSessionLaunchError =
  | { code: "project_not_found" }
  | { code: "no_repo" }
  | { code: "card_busy" }
  | { code: "agent_os"; error: AgentOsError }

type SpecSessionLaunch = DomainResult<
  { id: DevSpecSessionId; runId: string },
  SpecSessionLaunchError
>

function requestOf(input: SpecSessionInput, repo: string): RunCreate["request"] {
  const common = {
    repo,
    feature: input.feature,
    new_feature: input.newFeature,
    sources: input.attachmentIds,
  }
  const instructions = composeInstructions(input.instructions, input.urls)
  const optional = instructions === "" ? {} : { instructions }

  switch (input.type) {
    case "DOCUMENT":
      return {
        type: "document",
        ...common,
        ...optional,
        document: input.document.toLowerCase() as Lowercase<DevDocument>,
      }
    case "DECOUPAGE":
      return { type: "specs", ...common, ...optional }
    case "SPEC_RAPIDE":
      return { type: "quick_spec", ...common, instructions, slug: devSlugOf(input.title) }
    default:
      return assertNever(input)
  }
}

// Seule une spec rapide a une carte d'origine, prise dans son projet : un formulaire qui a changé de projet la perd.
async function originCardOf(input: SpecSessionInput): Promise<DevCardId | null> {
  if (input.type !== "SPEC_RAPIDE" || input.cardId === null) return null
  const kept = await prisma.devCard.count({
    where: { id: input.cardId, projectId: input.projectId },
  })
  return kept > 0 ? input.cardId : null
}

export type CardSessionError = { code: "card_busy" } | { code: "agent_os"; error: AgentOsError }

/**
 * Ce qui fait travailler une session d'une carte (lancement, relance) passe ici : sous son verrou, refusé tant qu'une
 * de ses sessions tourne. Toutes les non soldées se relisent, une ancienne pouvant avoir été relancée.
 */
export function whileCardIdle<T, E extends { code: string }>(
  cardId: DevCardId,
  start: (tx: Prisma.TransactionClient) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | CardSessionError>> {
  return prisma.$transaction(
    async (tx): Promise<DomainResult<T, E | CardSessionError>> => {
      await lockLaunches(tx, `spec:${cardId}`)
      const pending = await tx.devSpecSession.findMany({
        where: { cardId, ...UNSETTLED_DEV_RUN },
        select: { runId: true },
      })
      const running = await isAnyRunStillActive(pending)
      if (!running.ok) return fail<CardSessionError>({ code: "agent_os", error: running.error })
      if (running.value) return fail<CardSessionError>({ code: "card_busy" })
      return start(tx)
    },
    { timeout: LAUNCH_TRANSACTION_TIMEOUT_MS },
  )
}

interface Launch {
  readonly input: SpecSessionInput
  readonly repo: string
  readonly cardId: DevCardId | null
  readonly idempotencyKey: string
}

// La carte reste dans l'app : agent-os la refuse sur ces runs.
async function sendSession(
  db: Prisma.TransactionClient,
  { input, repo, cardId, idempotencyKey }: Launch,
): Promise<SpecSessionLaunch> {
  const created = await createRunOrRenewKey(requestOf(input, repo), idempotencyKey)
  if (!created.ok) return fail({ code: "agent_os", error: created.error })
  const read = sessionReadOf(created.value.run)
  if (read === null) throw new Error("agent-os answered a spec session with another type of run")

  const fromForm = {
    title: input.type === "SPEC_RAPIDE" ? input.title : null,
    sourceNames: [...input.attachmentNames, ...input.urls],
    cardId,
  }
  // Une lecture a pu rattacher le run avant cette écriture : il lui manque ce que seul le formulaire sait.
  const { id } = await db.devSpecSession.upsert({
    where: { runId: read.row.runId },
    create: { ...read.row, ...read.state, ...fromForm, projectId: input.projectId },
    update: fromForm,
    select: { id: true },
  })
  return ok({ id: devSpecSessionIdSchema.parse(id), runId: read.row.runId })
}

/** Une carte n'a qu'une session active. */
export async function launchSpecSession(
  input: SpecSessionInput,
  idempotencyKey: string,
): Promise<SpecSessionLaunch> {
  const project = await prisma.devProject.findUnique({
    where: { id: input.projectId },
    select: { repo: true },
  })
  if (project === null) return fail({ code: "project_not_found" })
  if (project.repo === null) return fail({ code: "no_repo" })

  const cardId = await originCardOf(input)
  const launch: Launch = { input, repo: project.repo, cardId, idempotencyKey }
  if (cardId === null) return sendSession(prisma, launch)
  return whileCardIdle(cardId, (tx) => sendSession(tx, launch))
}

/** Relance le run d'une session, qui le garde : sa carte, s'il en a une, ne doit pas avoir d'autre session au travail. */
export async function retrySpecSession(
  id: DevSpecSessionId,
): Promise<DomainResult<{ runId: string }, NotFound | CardSessionError>> {
  const session = await prisma.devSpecSession.findUnique({
    where: { id },
    select: { runId: true, cardId: true },
  })
  if (session === null) return fail({ code: "not_found" })
  const { runId, cardId } = session

  const retry = async (): Promise<DomainResult<{ runId: string }, CardSessionError>> => {
    const retried = await retryRun(runId)
    if (!retried.ok) return fail({ code: "agent_os", error: retried.error })
    await recordSessionRuns([retried.value])
    return ok({ runId })
  }
  return cardId === null ? retry() : whileCardIdle(devCardIdSchema.parse(cardId), retry)
}
