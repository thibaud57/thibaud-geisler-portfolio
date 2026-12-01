import { beforeEach, describe, expect, it } from "vitest"

import { assistantConversationIdSchema } from "@/lib/ids"
import { AGENT_CONVERSATION_ID, newTurn, seedConversation, turnOf } from "@/testing/assistant"
import { prisma, resetDatabase } from "@/testing/prisma"

import {
  conversationOf,
  deleteConversation,
  purgeExpiredConversations,
  recordFirstTurn,
  recordNextTurn,
  settleTurn,
} from "./conversations"

beforeEach(resetDatabase)

describe("recordFirstTurn", () => {
  it("records one conversation when the same run is recorded twice", async () => {
    const input = {
      agentConversationId: AGENT_CONVERSATION_ID,
      title: "Qualifie ce lead",
      turn: newTurn({ runId: "run-1", page: "Leads" }),
    }
    const first = await recordFirstTurn(input)

    const second = await recordFirstTurn(input)

    expect(second).toBe(first)
    expect(await prisma.assistantConversation.count()).toBe(1)
    expect(await prisma.assistantConversation.findUnique({ where: { id: first } })).toMatchObject({
      title: "Qualifie ce lead",
      startPage: "Leads",
    })
  })

  it("records one conversation when the same run is recorded twice at once", async () => {
    const input = {
      agentConversationId: AGENT_CONVERSATION_ID,
      title: "Qualifie ce lead",
      turn: newTurn({ runId: "run-1" }),
    }

    const [first, second] = await Promise.all([recordFirstTurn(input), recordFirstTurn(input)])

    expect(second).toBe(first)
    expect(await prisma.assistantConversation.count()).toBe(1)
  })

  it("stores the turn and dates the conversation from it", async () => {
    const at = new Date("2026-11-30T09:15:00Z")

    const id = await recordFirstTurn({
      agentConversationId: AGENT_CONVERSATION_ID,
      title: "Qualifie ce lead",
      turn: newTurn({ runId: "run-1", at, attachmentNames: ["cv.pdf"] }),
    })

    expect(await prisma.assistantConversation.findUnique({ where: { id } })).toMatchObject({
      lastMessageAt: at,
    })
    expect(await turnOf("run-1")).toMatchObject({
      conversationId: id,
      message: "Qualifie ce lead",
      newSession: true,
      attachmentNames: ["cv.pdf"],
      outcome: null,
    })
  })
})

describe("recordNextTurn", () => {
  it("writes the turn and moves the last message to its date", async () => {
    const id = await seedConversation({ turns: [{ runId: "run-1" }] })
    const at = new Date("2026-11-30T11:00:00Z")

    await recordNextTurn(id, newTurn({ runId: "run-2", newSession: false, at }))

    expect(await turnOf("run-2")).toMatchObject({ conversationId: id, newSession: false })
    expect(await prisma.assistantConversation.findUnique({ where: { id } })).toMatchObject({
      lastMessageAt: at,
    })
  })

  it("writes one turn when the same run is recorded twice", async () => {
    const id = await seedConversation({ turns: [{ runId: "run-1" }] })
    const turn = newTurn({ runId: "run-2", at: new Date("2026-11-30T11:00:00Z") })
    await recordNextTurn(id, turn)

    await recordNextTurn(id, { ...turn, at: new Date("2026-11-30T12:00:00Z") })

    expect(await prisma.assistantTurn.count({ where: { conversationId: id } })).toBe(2)
    expect(await prisma.assistantConversation.findUnique({ where: { id } })).toMatchObject({
      lastMessageAt: turn.at,
    })
  })

  it("reports a conversation deleted in the meantime as gone and writes no turn", async () => {
    const id = await seedConversation({ turns: [{ runId: "run-1" }] })
    await deleteConversation(id)

    const recorded = await recordNextTurn(id, newTurn({ runId: "run-2" }))

    expect(recorded).toBe("gone")
    expect(await turnOf("run-2")).toBeNull()
  })
})

describe("settleTurn", () => {
  it("writes a settlement only once", async () => {
    await seedConversation({ turns: [{ runId: "run-1" }] })
    await settleTurn("run-1", {
      reply: "Lead créé.",
      outcome: "DONE",
      failureReason: null,
      quotaResetsAt: null,
    })

    const written = await settleTurn("run-1", {
      reply: "Autre",
      outcome: "FAILED",
      failureReason: "worker_lost",
      quotaResetsAt: null,
    })

    expect(written).toBe(false)
    expect(await turnOf("run-1")).toMatchObject({ reply: "Lead créé.", outcome: "DONE" })
  })

  it("settles an open turn with its failure and quota reset", async () => {
    await seedConversation({ turns: [{ runId: "run-1" }] })
    const quotaResetsAt = new Date("2026-11-30T14:00:00Z")

    const written = await settleTurn("run-1", {
      reply: null,
      outcome: "FAILED",
      failureReason: "quota",
      quotaResetsAt,
    })

    expect(written).toBe(true)
    expect(await turnOf("run-1")).toMatchObject({
      reply: null,
      outcome: "FAILED",
      failureReason: "quota",
      quotaResetsAt,
    })
  })

  it("writes nothing for an unknown run", async () => {
    const written = await settleTurn("run-unknown", {
      reply: "Lead créé.",
      outcome: "DONE",
      failureReason: null,
      quotaResetsAt: null,
    })

    expect(written).toBe(false)
  })
})

describe("conversationOf", () => {
  it("lists the unsettled runs in turn order", async () => {
    const id = await seedConversation({
      turns: [{ runId: "run-1" }, { runId: "run-2", outcome: "DONE" }, { runId: "run-3" }],
    })

    const ref = await conversationOf(id)

    expect(ref).toMatchObject({ id, unsettledRunIds: ["run-1", "run-3"] })
  })

  it("returns no unsettled run when every turn is settled", async () => {
    const id = await seedConversation({ turns: [{ runId: "run-1", outcome: "DONE" }] })

    const ref = await conversationOf(id)

    expect(ref?.unsettledRunIds).toEqual([])
  })

  it("exposes the agent-os conversation and the last message date", async () => {
    const lastMessageAt = new Date("2026-11-29T08:00:00Z")
    const id = await seedConversation({ lastMessageAt })
    const stored = await prisma.assistantConversation.findUniqueOrThrow({ where: { id } })

    const ref = await conversationOf(id)

    expect(ref).toMatchObject({ agentConversationId: stored.agentConversationId, lastMessageAt })
  })

  it("returns null for an unknown conversation", async () => {
    const unknown = assistantConversationIdSchema.parse("0192f2c0-0000-7000-8000-000000000000")

    const ref = await conversationOf(unknown)

    expect(ref).toBeNull()
  })
})

describe("purgeExpiredConversations", () => {
  it("deletes conversations 30 days old with their turns and keeps younger ones", async () => {
    const expired = await seedConversation({
      lastMessageAt: new Date("2026-10-28T10:00:00Z"),
      turns: [{ runId: "run-expired" }],
    })
    const kept = await seedConversation({
      lastMessageAt: new Date("2026-10-28T10:00:01Z"),
      turns: [{ runId: "run-kept" }],
    })

    const purged = await purgeExpiredConversations(new Date("2026-11-27T10:00:00Z"))

    expect(purged).toBe(1)
    expect(await conversationOf(expired)).toBeNull()
    expect(await turnOf("run-expired")).toBeNull()
    expect(await conversationOf(kept)).not.toBeNull()
    expect(await turnOf("run-kept")).not.toBeNull()
  })
})

describe("deleteConversation", () => {
  it("deletes the turns with the conversation", async () => {
    const id = await seedConversation({ turns: [{ runId: "run-1" }, { runId: "run-2" }] })

    await deleteConversation(id)

    expect(await conversationOf(id)).toBeNull()
    expect(await prisma.assistantTurn.count()).toBe(0)
  })
})
