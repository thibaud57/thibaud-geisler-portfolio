"use server"

import "server-only"

import { revalidatePath } from "next/cache"

import type { StopOut } from "@/generated/agent-os/types.gen"
import { ADMIN_CONVERSATIONS_PATH } from "@/lib/admin/routes"
import type { DeleteOutcome } from "@/lib/admin/delete-outcome"
import { runIdSchema } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import {
  CONVERSATION_EXPIRED_MESSAGE,
  CONVERSATION_GONE_MESSAGE,
} from "@/lib/assistant/conversations"
import { getCurrentUser } from "@/lib/get-current-user"
import { assistantConversationIdSchema, type AssistantConversationId } from "@/lib/ids"
import { assistantMessageSchema, type AssistantMessageInput } from "@/lib/schemas/assistant"
import { createActionLogger } from "@/lib/server-utils"
import { deleteConversation } from "@/server/assistant/conversations"
import { settleRunTurn } from "@/server/assistant/settle"
import {
  readConversation,
  sendMessage,
  stopActiveTurn,
  stopTurnBeforeDelete,
  type ConversationError,
} from "@/server/assistant/turns"
import { ok } from "@/server/result"

import { deleteEntity } from "./_support/shared"
import { INVALID_REQUEST_MESSAGE } from "./agent-jobs.types"
import {
  assistantErrorMessage,
  assistantRefusalOf,
  type AssistantActionResult,
  type AssistantConversationView,
  type AssistantRefusal,
} from "./assistant.types"
import type { RefusalReason } from "./refusal.types"

const refusal = (reason: RefusalReason, message: string): AssistantRefusal => ({
  ok: false,
  reason,
  message,
})
const invalidRequest = refusal("invalid_request", INVALID_REQUEST_MESSAGE)

function conversationRefusalOf(error: ConversationError): AssistantRefusal {
  switch (error.code) {
    case "gone":
      return refusal("gone", CONVERSATION_GONE_MESSAGE)
    case "expired":
      return refusal("expired", CONVERSATION_EXPIRED_MESSAGE)
    case "agent_os":
      return assistantRefusalOf(error.error)
    default:
      return assertNever(error)
  }
}

export async function sendAssistantMessage(
  rawInput: AssistantMessageInput,
): Promise<AssistantActionResult<{ conversationId: AssistantConversationId; runId: string }>> {
  await getCurrentUser()

  return createActionLogger("sendAssistantMessage", async ({ log }) => {
    const input = assistantMessageSchema.safeParse(rawInput)
    if (!input.success) {
      const textIssue = input.error.issues.find((issue) => issue.path[0] === "text")
      return textIssue?.code === "custom"
        ? refusal("invalid_request", textIssue.message)
        : invalidRequest
    }

    const sent = await sendMessage(input.data)
    if (!sent.ok) return conversationRefusalOf(sent.error)

    const { conversationId, runId, newSession } = sent.value
    revalidatePath(ADMIN_CONVERSATIONS_PATH)
    log.info({ event: "assistant:message_sent", conversationId, runId, newSession })
    return ok({ conversationId, runId })
  })
}

export async function stopAssistantTurn(
  rawConversationId: string,
): Promise<AssistantActionResult<{ outcome: StopOut["outcome"] }>> {
  await getCurrentUser()

  return createActionLogger("stopAssistantTurn", async ({ log }) => {
    const id = assistantConversationIdSchema.safeParse(rawConversationId)
    if (!id.success) return invalidRequest

    const stopped = await stopActiveTurn(id.data)
    if (!stopped.ok) return conversationRefusalOf(stopped.error)
    if (stopped.value === null) return ok({ outcome: "already_finished" as const })

    const { runId, outcome } = stopped.value
    log.info({ event: "assistant:turn_stopped", runId, outcome })
    return ok({ outcome })
  })
}

export async function settleAssistantTurn(rawRunId: string): Promise<AssistantActionResult<null>> {
  await getCurrentUser()

  return createActionLogger("settleAssistantTurn", async () => {
    const runId = runIdSchema.safeParse(rawRunId)
    if (!runId.success) return invalidRequest

    const settled = await settleRunTurn(runId.data)
    return settled.ok ? ok(null) : assistantRefusalOf(settled.error)
  })
}

export async function readAssistantConversation(
  rawConversationId: string,
): Promise<AssistantActionResult<AssistantConversationView>> {
  await getCurrentUser()

  return createActionLogger("readAssistantConversation", async () => {
    const id = assistantConversationIdSchema.safeParse(rawConversationId)
    if (!id.success) return invalidRequest

    const read = await readConversation(id.data)
    return read.ok ? read : conversationRefusalOf(read.error)
  })
}

export async function deleteAssistantConversation(
  rawConversationId: string,
): Promise<DeleteOutcome> {
  await getCurrentUser()

  const id = assistantConversationIdSchema.safeParse(rawConversationId)
  if (!id.success) return { status: "failed" }
  const conversationId = id.data

  return deleteEntity<DeleteOutcome>({
    actionName: "deleteAssistantConversation",
    events: {
      success: "assistant:conversation_deleted",
      failure: "assistant:conversation_delete_failed",
    },
    successLogFields: { conversationId },
    precondition: async ({ log }) => {
      const stopped = await stopTurnBeforeDelete(conversationId)
      if (!stopped.ok) {
        const { runId, error } = stopped.error
        log.error({
          event: "assistant:conversation_delete_failed",
          conversationId,
          runId,
          cause: error.code,
        })
        // Tour actif impossible à arrêter : la modale dit pourquoi, comme un refus métier
        return { status: "denied", reason: assistantErrorMessage(error) }
      }

      if (stopped.value !== null) {
        const { runId, outcome } = stopped.value
        log.info({ event: "assistant:turn_stopped", runId, outcome })
      }
      return null
    },
    // Une seule instruction (les tours suivent par la cascade de la base) : son P2025 ne vient que de la ligne absente
    exists: () => Promise.resolve(false),
    destroy: () => deleteConversation(conversationId),
    invalidateCaches: () => {
      revalidatePath(ADMIN_CONVERSATIONS_PATH)
    },
    onSuccess: () => ({ status: "deleted" }),
    onUnknownError: () => ({ status: "failed" }),
  })
}
