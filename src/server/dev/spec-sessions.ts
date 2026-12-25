import "server-only"

import type { RunCreate } from "@/generated/agent-os/types.gen"
import type { DevDocument, Prisma } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { isActiveRun } from "@/lib/dev/card-runs"
import { isPullRequestClosed } from "@/lib/dev/pull-requests"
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
import { abandonRun, retryRun, sendRunMessage } from "@/server/agent-os/client"
import { isRunNotFound, type AgentOsError } from "@/server/agent-os/errors"
import { createRunOrRenewKey } from "@/server/agent-os/launch-run"
import { getRunIfKept } from "@/server/agent-os/read-run"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { whileCardIdle, type CardIdleError } from "./card-idle"
import { recordLaunchIn, recordSessionRuns, settlePurgedSessions } from "./spec-session-runs"

export type SpecSessionLaunchError =
  { code: "project_not_found" } | { code: "no_repo" } | CardIdleError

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

// Une session née d'une carte ne travaille ni avec une autre de ses sessions ni avec un de ses runs.
const EVERY_CARD_WORKER = ["session", "run"] as const

// Sans carte d'origine, rien à attendre ; avec, `start` passe sous son verrou et reçoit sa transaction.
function whenCardIdle<T, E extends { code: string }>(
  cardId: string | null,
  start: (locked?: Prisma.TransactionClient) => Promise<DomainResult<T, E>>,
  except?: string,
): Promise<DomainResult<T, E | CardIdleError>> {
  return cardId === null
    ? start()
    : whileCardIdle(devCardIdSchema.parse(cardId), { blockers: EVERY_CARD_WORKER, except }, start)
}

interface Launch {
  readonly input: SpecSessionInput
  readonly repo: string
  readonly cardId: DevCardId | null
  readonly idempotencyKey: string
}

// La carte reste dans l'app : agent-os la refuse sur ces runs. `locked` : la transaction du verrou de sa carte.
async function sendSession(
  { input, repo, cardId, idempotencyKey }: Launch,
  locked?: Prisma.TransactionClient,
): Promise<SpecSessionLaunch> {
  const created = await createRunOrRenewKey(requestOf(input, repo), idempotencyKey)
  if (!created.ok) return fail({ code: "agent_os", error: created.error })
  const { run } = created.value
  const form = {
    title: input.type === "SPEC_RAPIDE" ? input.title : null,
    sourceNames: [...input.attachmentNames, ...input.urls],
    cardId,
  }
  const record = (tx: Prisma.TransactionClient) => recordLaunchIn(tx, input.projectId, run, form)
  const id = locked ? await record(locked) : await prisma.$transaction(record)
  return ok({ id: devSpecSessionIdSchema.parse(id), runId: run.id })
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
  return whenCardIdle(cardId, (locked) => sendSession(launch, locked))
}

/** Relance le run d'une session, qui le garde : sa carte, s'il en a une, ne doit avoir ni autre session ni run au travail. */
export async function retrySpecSession(
  id: DevSpecSessionId,
): Promise<DomainResult<{ runId: string }, NotFound | CardIdleError>> {
  const session = await prisma.devSpecSession.findUnique({
    where: { id },
    select: { runId: true, cardId: true },
  })
  if (session === null) return fail({ code: "not_found" })
  const { runId, cardId } = session

  const retry = async (): Promise<DomainResult<{ runId: string }, CardIdleError>> => {
    const retried = await retryRun(runId)
    if (!retried.ok) return fail({ code: "agent_os", error: retried.error })
    await recordSessionRuns([retried.value])
    return ok({ runId })
  }
  return whenCardIdle(cardId, retry)
}

// `relaunch_only` : en échec ou arrêtée, son run ne prend plus de message.
export type FollowUpError =
  | NotFound
  | { code: "input_closed" }
  | { code: "pull_request_closed" }
  | { code: "relaunch_only" }
  | CardIdleError

const isNotRetouchable = (error: AgentOsError): boolean =>
  error.code === "rejected" && error.reason === "not_retouchable"

/**
 * Un message à une session à l'arrêt : une retouche, nouveau tour, sur une session terminée, sinon la relance de son
 * run. Tant qu'aucune lecture n'a enregistré le run, la clé rejouée après une réponse perdue le retrouve.
 */
export async function requestFollowUp(
  id: DevSpecSessionId,
  message: string,
  idempotencyKey: string,
  attachmentIds: string[],
): Promise<DomainResult<{ runId: string }, FollowUpError>> {
  const session = await prisma.devSpecSession.findUnique({
    where: { id },
    select: {
      runId: true,
      cardId: true,
      status: true,
      abandonedAt: true,
      pullRequest: { select: { state: true } },
    },
  })
  if (session === null) return fail({ code: "not_found" })
  const { runId, cardId, status, abandonedAt, pullRequest } = session
  if (abandonedAt !== null || isActiveRun({ status })) return fail({ code: "input_closed" })
  if (isPullRequestClosed(pullRequest)) return fail({ code: "pull_request_closed" })

  const send = async (): Promise<DomainResult<{ runId: string }, FollowUpError>> => {
    const sent = await sendRunMessage(runId, message, idempotencyKey, attachmentIds)
    if (!sent.ok) {
      // Jugé sur le statut qui a décidé de l'envoi : relu après le refus, il aurait pu changer.
      return status !== "DONE" && isNotRetouchable(sent.error)
        ? fail({ code: "relaunch_only" })
        : fail({ code: "agent_os", error: sent.error })
    }
    const run = sent.value
    // Une retouche d'un run que la base ne sait pas terminé : il se relit d'abord, son résultat avec. Illisible,
    // rien ne s'écrit : l'envoi échoue et sa clé rejouée le reprend.
    const followed = run.id !== runId && status !== "DONE" ? await getRunIfKept(runId) : null
    if (followed && !followed.ok) return fail({ code: "agent_os", error: followed.error })
    await recordSessionRuns(followed?.value ? [followed.value, run] : [run])
    return ok({ runId: run.id })
  }
  return whenCardIdle(cardId, send, runId)
}

/** Abandonne le dernier tour d'une session, un run purgé comme un autre. */
export async function abandonSpecSession(
  id: DevSpecSessionId,
): Promise<
  DomainResult<{ id: DevSpecSessionId }, NotFound | { code: "agent_os"; error: AgentOsError }>
> {
  const session = await prisma.devSpecSession.findUnique({ where: { id }, select: { runId: true } })
  if (session === null) return fail({ code: "not_found" })

  const abandoned = await abandonRun(session.runId)
  if (!abandoned.ok && !isRunNotFound(abandoned.error)) {
    return fail({ code: "agent_os", error: abandoned.error })
  }
  if (abandoned.ok) await recordSessionRuns([abandoned.value])
  else await settlePurgedSessions([session.runId])
  return ok({ id })
}
