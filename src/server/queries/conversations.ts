import "server-only"

import type { AssistantTurnOutcome, Prisma } from "@/generated/prisma/client"
import { conversationMessageCount, replyExcerpt } from "@/lib/assistant/conversations"
import { assistantConversationIdSchema, type AssistantConversationId } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import { purgeExpiredConversations } from "@/server/assistant/conversations"

export interface ConversationRow {
  readonly id: AssistantConversationId
  readonly title: string
  readonly startPage: string
  readonly messageCount: number
  readonly lastMessageAt: Date
  readonly excerpt: string
}

export interface StoredTurn {
  readonly runId: string
  readonly message: string
  readonly page: string
  readonly newSession: boolean
  readonly reply: string | null
  readonly outcome: AssistantTurnOutcome | null
  readonly failureReason: string | null
  readonly quotaResetsAt: Date | null
  readonly attachmentNames: readonly string[]
}

export interface ConversationThread {
  readonly id: AssistantConversationId
  readonly startPage: string
  readonly turns: readonly StoredTurn[]
}

// Comme les candidats échus du sourcing : la suppression a lieu à la lecture, sans tâche planifiée.
async function purgeExpired(now: Date): Promise<void> {
  const count = await purgeExpiredConversations(now)
  if (count > 0) logger.info({ event: "assistant:conversations_expired", count })
}

const TURN_ORDER = [
  { createdAt: "asc" },
  { id: "asc" },
] satisfies Prisma.AssistantTurnOrderByWithRelationInput[]

// Sans `use cache`, comme les autres lectures admin : la liste relit la base juste après ses propres mutations.
export async function findConversations(now: Date): Promise<readonly ConversationRow[]> {
  await purgeExpired(now)

  const rows = await prisma.assistantConversation.findMany({
    orderBy: { lastMessageAt: "desc" },
    include: { turns: { select: { reply: true }, orderBy: TURN_ORDER } },
  })

  return rows.map((row) => ({
    id: assistantConversationIdSchema.parse(row.id),
    title: row.title,
    startPage: row.startPage,
    messageCount: conversationMessageCount(row.turns),
    lastMessageAt: row.lastMessageAt,
    excerpt: replyExcerpt(row.turns.findLast((turn) => turn.reply)?.reply ?? ""),
  }))
}

export async function findConversationThread(
  id: AssistantConversationId,
  now: Date,
): Promise<ConversationThread | null> {
  await purgeExpired(now)

  const row = await prisma.assistantConversation.findUnique({
    where: { id },
    include: { turns: { orderBy: TURN_ORDER } },
  })
  if (row === null) return null

  return {
    id,
    startPage: row.startPage,
    turns: row.turns.map((turn) => ({
      runId: turn.runId,
      message: turn.message,
      page: turn.page,
      newSession: turn.newSession,
      reply: turn.reply,
      outcome: turn.outcome,
      failureReason: turn.failureReason,
      quotaResetsAt: turn.quotaResetsAt,
      attachmentNames: turn.attachmentNames,
    })),
  }
}
