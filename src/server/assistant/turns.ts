import "server-only"

import type { MessageIn, StopOut } from "@/generated/agent-os/types.gen"
import { adminPageTitleOf } from "@/lib/admin/page-title"
import { isConversationExpired } from "@/lib/assistant/conversations"
import { messageForAgent, pageContextLine } from "@/lib/assistant/page-context"
import type { AssistantConversationId } from "@/lib/ids"
import type { AssistantMessage } from "@/lib/schemas/assistant"
import { sendConversationMessage, startConversation, stopRun } from "@/server/agent-os/client"
import { isRunNotFound, type AgentOsError } from "@/server/agent-os/errors"
import { findConversationThread, type ConversationThread } from "@/server/queries/conversations"
import { fail, ok, type DomainResult } from "@/server/result"

import {
  conversationOf,
  recordFirstTurn,
  recordNextTurn,
  type ConversationRef,
  type NewTurn,
} from "./conversations"
import { settleRunTurn } from "./settle"

interface AgentOsFailure {
  readonly code: "agent_os"
  readonly error: AgentOsError
}

export type ConversationError =
  { readonly code: "gone" } | { readonly code: "expired" } | AgentOsFailure

export interface SentTurn {
  readonly conversationId: AssistantConversationId
  readonly runId: string
  readonly newSession: boolean
}

// `activeRunId` : le tour que la fenêtre suit en direct, aucun quand tous les tours sont réglés.
export type AssistantConversationView = ConversationThread & { readonly activeRunId: string | null }

export interface StoppedTurn {
  readonly runId: string
  readonly outcome: StopOut["outcome"]
}

const agentOsFailure = (error: AgentOsError): { ok: false; error: AgentOsFailure } =>
  fail({ code: "agent_os", error })

// Le dernier tour non réglé est le seul qui peut tourner : agent-os refuse un tour pendant un autre (`conversation_busy`).
const activeRunOf = (ref: ConversationRef): string | undefined => ref.unsettledRunIds.at(-1)

type TurnOf = (runId: string, newSession: boolean) => NewTurn

async function openConversation(
  message: MessageIn,
  title: string,
  turnOf: TurnOf,
): Promise<DomainResult<SentTurn, ConversationError>> {
  const started = await startConversation(message)
  if (!started.ok) return agentOsFailure(started.error)

  const { conversation_id, run, new_session } = started.value
  const conversationId = await recordFirstTurn({
    agentConversationId: conversation_id,
    title,
    turn: turnOf(run.id, new_session),
  })
  return ok({ conversationId, runId: run.id, newSession: new_session })
}

async function continueConversation(
  conversationId: AssistantConversationId,
  message: MessageIn,
  turnOf: TurnOf,
): Promise<DomainResult<SentTurn, ConversationError>> {
  const ref = await conversationOf(conversationId)
  if (ref === null) return fail({ code: "gone" })
  if (isConversationExpired(ref.lastMessageAt, new Date())) return fail({ code: "expired" })

  const sent = await sendConversationMessage(ref.agentConversationId, message)
  if (!sent.ok) return agentOsFailure(sent.error)

  const { run, new_session } = sent.value
  const recorded = await recordNextTurn(ref.id, turnOf(run.id, new_session))
  if (recorded === "gone") return fail({ code: "gone" })
  return ok({ conversationId: ref.id, runId: run.id, newSession: new_session })
}

/** Envoie un message à l'assistant : le premier ouvre la conversation, les suivants la poursuivent tant qu'elle n'est pas échue. */
export function sendMessage(
  input: AssistantMessage,
): Promise<DomainResult<SentTurn, ConversationError>> {
  const {
    conversationId,
    text,
    pathname,
    detailId,
    detailEntity,
    pageRecord,
    attachments,
    idempotencyKey,
  } = input
  const attachmentNames = attachments.map(({ name }) => name)
  const message: MessageIn = {
    message: messageForAgent(
      pageContextLine({ pathname, detailId, detailEntity, pageRecord }),
      text,
    ),
    attachments: attachments.map(({ id }) => id),
    idempotency_key: idempotencyKey,
  }
  // Daté à la réponse d'agent-os, au moment de l'écriture : un appel lent ne recule pas le dernier message
  const turnOf: TurnOf = (runId, newSession) => ({
    runId,
    message: text,
    page: adminPageTitleOf(pathname),
    newSession,
    attachmentNames,
    at: new Date(),
  })

  return conversationId === null
    ? openConversation(message, text === "" ? attachmentNames.join(", ") : text, turnOf)
    : continueConversation(conversationId, message, turnOf)
}

/** Arrête le tour actif ; `null` quand aucun tour ne tourne. */
export async function stopActiveTurn(
  conversationId: AssistantConversationId,
): Promise<DomainResult<StoppedTurn | null, Exclude<ConversationError, { code: "expired" }>>> {
  const ref = await conversationOf(conversationId)
  if (ref === null) return fail({ code: "gone" })

  const runId = activeRunOf(ref)
  if (runId === undefined) return ok(null)

  const stopped = await stopRun(runId)
  if (!stopped.ok) return agentOsFailure(stopped.error)
  return ok({ runId, outcome: stopped.value.outcome })
}

/**
 * Arrête le tour actif avant la suppression : sinon il continuerait chez agent-os sans fil pour le suivre.
 * Un run purgé par agent-os n'a plus rien à arrêter : sans ce cas, son tour jamais réglé bloquerait la suppression.
 */
export async function stopTurnBeforeDelete(
  conversationId: AssistantConversationId,
): Promise<DomainResult<StoppedTurn | null, AgentOsFailure & { readonly runId: string }>> {
  const ref = await conversationOf(conversationId)
  const runId = ref === null ? undefined : activeRunOf(ref)
  if (runId === undefined) return ok(null)

  const stopped = await stopRun(runId)
  if (stopped.ok) return ok({ runId, outcome: stopped.value.outcome })
  return isRunNotFound(stopped.error)
    ? ok(null)
    : fail({ code: "agent_os", error: stopped.error, runId })
}

/** Fil d'une conversation, après le règlement de ses tours restés en attente. */
export async function readConversation(
  conversationId: AssistantConversationId,
): Promise<DomainResult<AssistantConversationView, ConversationError>> {
  const now = new Date()
  const ref = await conversationOf(conversationId)
  if (ref === null) return fail({ code: "gone" })

  // Une conversation échue n'est plus réglée : la lecture du fil la supprime.
  const expired = isConversationExpired(ref.lastMessageAt, now)
  const runIds = expired ? [] : ref.unsettledRunIds
  const settled = await Promise.all(
    runIds.map(async (runId) => ({ runId, result: await settleRunTurn(runId) })),
  )
  const unsettled = settled.map(({ result }) => result).find((result) => !result.ok)
  if (unsettled !== undefined) return agentOsFailure(unsettled.error)

  const thread = await findConversationThread(conversationId, now)
  if (thread === null) return fail({ code: expired ? "expired" : "gone" })

  const active = settled.find(({ result }) => result.ok && result.value === "active")
  return ok({ ...thread, activeRunId: active?.runId ?? null })
}
