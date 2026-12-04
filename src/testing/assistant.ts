import type { AssistantTurn } from "@/generated/prisma/client"
import { assistantConversationIdSchema, type AssistantConversationId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { AgentOsConversationRun } from "@/server/agent-os/client"
import {
  turnData,
  type ConversationRef,
  type NewTurn,
  type TurnSettlement,
} from "@/server/assistant/conversations"

import { agentOsRun } from "./agent-os-fixtures"

export const AGENT_CONVERSATION_ID = "5d0c4c1e-8a37-4b0e-9f0a-2c6b7e1d3a44"
export const UNKNOWN_CONVERSATION_ID = assistantConversationIdSchema.parse(
  "0192f2c0-0000-7000-8000-000000000000",
)

const FIRST_TURN_AT = new Date("2026-11-30T10:00:00Z")
const MINUTE_MS = 60_000

export const newTurn = (overrides: Partial<NewTurn> = {}): NewTurn => ({
  runId: "run-1",
  message: "Qualifie ce lead",
  page: "Leads",
  newSession: true,
  attachmentNames: [],
  at: FIRST_TURN_AT,
  ...overrides,
})

export type SeedTurn = Partial<NewTurn> & Partial<TurnSettlement>

// Les tours reçoivent `run-<rang>` et une minute d'écart par défaut : l'ordre des tours se lit sur `createdAt`.
export async function seedConversation(
  input: { lastMessageAt?: Date; turns?: readonly SeedTurn[] } = {},
): Promise<AssistantConversationId> {
  const turns = (input.turns ?? []).map(
    ({ reply, outcome, failureReason, quotaResetsAt, ...fields }, index) => {
      const turn = newTurn({
        runId: `run-${index + 1}`,
        at: new Date(FIRST_TURN_AT.getTime() + index * MINUTE_MS),
        ...fields,
      })
      return {
        ...turnData(turn),
        reply: reply ?? null,
        outcome: outcome ?? null,
        failureReason: failureReason ?? null,
        quotaResetsAt: quotaResetsAt ?? null,
      }
    },
  )
  const row = await prisma.assistantConversation.create({
    data: {
      agentConversationId: crypto.randomUUID(),
      title: "Qualifie ce lead",
      startPage: "Leads",
      lastMessageAt: input.lastMessageAt ?? turns.at(-1)?.createdAt ?? FIRST_TURN_AT,
      turns: { create: turns },
    },
  })
  return assistantConversationIdSchema.parse(row.id)
}

export const turnOf = (runId: string): Promise<AssistantTurn | null> =>
  prisma.assistantTurn.findUnique({ where: { runId } })

// Le type affiné que rendent `startConversation` et `sendConversationMessage` (`failure_reason` ouvert).
export const conversationRunOut = (
  overrides: Partial<AgentOsConversationRun> = {},
): AgentOsConversationRun => ({
  conversation_id: AGENT_CONVERSATION_ID,
  run: agentOsRun(),
  new_session: true,
  ...overrides,
})

// Dernier message à l'instant de l'appel : la conversation n'est pas échue pour une action qui lit l'horloge réelle.
export const conversationRef = (
  overrides: Partial<ConversationRef> & Pick<ConversationRef, "id">,
): ConversationRef => ({
  agentConversationId: AGENT_CONVERSATION_ID,
  lastMessageAt: new Date(),
  unsettledRunIds: [],
  ...overrides,
})
