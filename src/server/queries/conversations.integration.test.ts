import { beforeEach, describe, expect, it } from "vitest"

import { assistantConversationIdSchema } from "@/lib/ids"
import { seedConversation } from "@/testing/assistant"
import { prisma, resetDatabase } from "@/testing/prisma"

import { findConversations, findConversationThread } from "./conversations"

const NOW = new Date("2026-12-01T12:00:00Z")
const EXPIRED_AT = new Date("2026-11-01T12:00:00Z")

beforeEach(async () => {
  await resetDatabase(["AssistantConversation", "AssistantTurn"])
})

describe("findConversations", () => {
  it("lists a row with its title, start page, message count and last reply excerpt", async () => {
    await seedConversation({
      turns: [
        { runId: "run-a", reply: "Première réponse", outcome: "DONE" },
        { runId: "run-b", reply: "**Lead** [créé](https://example.com)", outcome: "DONE" },
        { runId: "run-c", reply: "", outcome: "INTERRUPTED" },
      ],
    })

    const rows = await findConversations(NOW)

    expect(rows).toEqual([
      expect.objectContaining({
        title: "Qualifie ce lead",
        startPage: "Leads",
        messageCount: 5,
        excerpt: "Lead créé",
      }),
    ])
  })

  it("orders the rows by last message, most recent first", async () => {
    const older = await seedConversation({
      lastMessageAt: new Date("2026-11-20T10:00:00Z"),
      turns: [{ runId: "run-old" }],
    })
    const newer = await seedConversation({
      lastMessageAt: new Date("2026-11-25T10:00:00Z"),
      turns: [{ runId: "run-new" }],
    })

    const rows = await findConversations(NOW)

    expect(rows.map(({ id }) => id)).toEqual([newer, older])
  })

  it("drops and deletes an expired conversation", async () => {
    await seedConversation({ lastMessageAt: EXPIRED_AT, turns: [{ runId: "run-old" }] })

    const rows = await findConversations(NOW)

    expect(rows).toEqual([])
    expect(await prisma.assistantConversation.count()).toBe(0)
  })
})

describe("findConversationThread", () => {
  it("returns the turns in the order they were sent", async () => {
    const id = await seedConversation({
      turns: [
        { runId: "run-1", message: "Premier", reply: "Un", outcome: "DONE" },
        { runId: "run-2", message: "Second", newSession: false },
      ],
    })

    const thread = await findConversationThread(id, NOW)

    expect(thread).toMatchObject({ id, startPage: "Leads" })
    expect(thread?.turns.map(({ message, outcome }) => [message, outcome])).toEqual([
      ["Premier", "DONE"],
      ["Second", null],
    ])
  })

  it("returns null and deletes an expired conversation", async () => {
    const id = await seedConversation({ lastMessageAt: EXPIRED_AT, turns: [{ runId: "run-old" }] })

    const thread = await findConversationThread(id, NOW)

    expect(thread).toBeNull()
    expect(await prisma.assistantConversation.count()).toBe(0)
  })

  it("returns null for an unknown conversation", async () => {
    const thread = await findConversationThread(
      assistantConversationIdSchema.parse(crypto.randomUUID()),
      NOW,
    )

    expect(thread).toBeNull()
  })
})
