import "server-only"

import type { AssistantTurnOutcome, Prisma } from "@/generated/prisma/client"
import { conversationExpiryCutoff } from "@/lib/assistant/conversations"
import { assistantConversationIdSchema, type AssistantConversationId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { isPrismaError, isRowGone, rowExists, violatedConstraint } from "@/lib/server-utils"

export const TURN_ORDER = [
  { createdAt: "asc" },
  { id: "asc" },
] satisfies Prisma.AssistantTurnOrderByWithRelationInput[]

export interface NewTurn {
  readonly runId: string
  readonly message: string
  readonly page: string
  readonly newSession: boolean
  readonly attachmentNames: readonly string[]
  readonly at: Date
}

export interface TurnSettlement {
  readonly reply: string | null
  readonly outcome: AssistantTurnOutcome
  readonly failureReason: string | null
  readonly quotaResetsAt: Date | null
}

export interface ConversationRef {
  readonly id: AssistantConversationId
  readonly agentConversationId: string
  readonly lastMessageAt: Date
  readonly unsettledRunIds: readonly string[]
}

// `createdAt` suit l'horloge injectée du tour : l'ordre du fil ne dépend pas de l'instant d'écriture.
export const turnData = (
  turn: NewTurn,
): Omit<Prisma.AssistantTurnCreateManyInput, "conversationId"> => ({
  runId: turn.runId,
  message: turn.message,
  page: turn.page,
  newSession: turn.newSession,
  attachmentNames: [...turn.attachmentNames],
  createdAt: turn.at,
})

// Un rejeu de la même clé (renvoi après un délai dépassé, ou deux envois simultanés) : agent-os rend le même run,
// l'écriture perdante bute sur le run du tour, ou d'abord sur la conversation d'agent-os pour un premier tour.
const DUPLICATE_TURN_CONSTRAINTS: ReadonlySet<string> = new Set([
  "AssistantTurn_runId_key",
  "AssistantConversation_agentConversationId_key",
])

const isDuplicateTurn = (err: unknown): boolean =>
  isPrismaError(err, "P2002") && DUPLICATE_TURN_CONSTRAINTS.has(violatedConstraint(err) ?? "")

const recordedConversationOf = async (runId: string): Promise<AssistantConversationId | null> => {
  const recorded = await prisma.assistantTurn.findUnique({ where: { runId } })
  return recorded === null ? null : assistantConversationIdSchema.parse(recorded.conversationId)
}

// Le tour déjà écrit par un rejeu fait foi.
export async function recordFirstTurn(input: {
  agentConversationId: string
  title: string
  turn: NewTurn
}): Promise<AssistantConversationId> {
  const { agentConversationId, title, turn } = input
  try {
    const created = await prisma.assistantConversation.create({
      data: {
        agentConversationId,
        title,
        startPage: turn.page,
        lastMessageAt: turn.at,
        turns: { create: turnData(turn) },
      },
    })
    return assistantConversationIdSchema.parse(created.id)
  } catch (err) {
    if (!isDuplicateTurn(err)) throw err
    const recorded = await recordedConversationOf(turn.runId)
    if (recorded === null) throw err
    return recorded
  }
}

/** `gone` : conversation supprimée ou purgée pendant l'envoi, après qu'agent-os a accepté le message. */
export async function recordNextTurn(
  conversationId: AssistantConversationId,
  turn: NewTurn,
): Promise<"recorded" | "gone"> {
  try {
    await prisma.assistantConversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: turn.at, turns: { create: turnData(turn) } },
    })
    return "recorded"
  } catch (err) {
    if (
      await isRowGone(err, () => rowExists(prisma.assistantConversation, { id: conversationId }))
    ) {
      return "gone"
    }
    if (!isDuplicateTurn(err) || (await recordedConversationOf(turn.runId)) === null) throw err
    return "recorded"
  }
}

// Écrit une seule fois : le premier règlement (flux ou relecture du run) l'emporte, le suivant est ignoré.
export async function settleTurn(runId: string, settlement: TurnSettlement): Promise<boolean> {
  const { count } = await prisma.assistantTurn.updateMany({
    where: { runId, outcome: null },
    data: settlement,
  })
  return count === 1
}

export async function conversationOf(id: AssistantConversationId): Promise<ConversationRef | null> {
  const row = await prisma.assistantConversation.findUnique({
    where: { id },
    include: {
      turns: {
        where: { outcome: null },
        select: { runId: true },
        orderBy: TURN_ORDER,
      },
    },
  })
  return row === null
    ? null
    : {
        id: assistantConversationIdSchema.parse(row.id),
        agentConversationId: row.agentConversationId,
        lastMessageAt: row.lastMessageAt,
        unsettledRunIds: row.turns.map((turn) => turn.runId),
      }
}

export async function purgeExpiredConversations(now: Date): Promise<number> {
  const { count } = await prisma.assistantConversation.deleteMany({
    where: { lastMessageAt: { lte: conversationExpiryCutoff(now) } },
  })
  return count
}

export async function deleteConversation(id: AssistantConversationId): Promise<void> {
  await prisma.assistantConversation.delete({ where: { id } })
}
