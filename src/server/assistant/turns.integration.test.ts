import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/server/agent-os/client", async (original) => ({
  ...(await original<typeof import("@/server/agent-os/client")>()),
  startConversation: vi.fn(),
  sendConversationMessage: vi.fn(),
  stopRun: vi.fn(),
}))
vi.mock("./settle", () => ({ settleRunTurn: vi.fn() }))

import { DAY_MS } from "@/lib/date-time"
import type { AssistantMessage } from "@/lib/schemas/assistant"
import { sendConversationMessage, startConversation, stopRun } from "@/server/agent-os/client"
import { ok } from "@/server/result"
import {
  agentOsRun,
  ATTACHMENT_ID as ATTACHMENT_1,
  rejected,
  runNotFound,
  unreachable,
} from "@/testing/agent-os-fixtures"
import {
  AGENT_CONVERSATION_ID,
  conversationRunOut,
  seedConversation,
  turnOf,
  UNKNOWN_CONVERSATION_ID as UNKNOWN_ID,
  type SeedTurn,
} from "@/testing/assistant"
import { DETAIL_ID, PAGE_RECORD_ID } from "@/testing/assistant-fixtures"
import { objectMatch } from "@/testing/matchers"
import { prisma, resetDatabase } from "@/testing/prisma"

import { deleteConversation } from "./conversations"
import { settleRunTurn } from "./settle"
import { readConversation, sendMessage, stopActiveTurn, stopTurnBeforeDelete } from "./turns"

const ATTACHMENT_2 = "0193a8f0-0000-7000-8000-0000000000a2"

const firstMessage = (overrides: Partial<AssistantMessage> = {}): AssistantMessage => ({
  conversationId: null,
  text: "Qualifie ce lead",
  pathname: "/admin/leads",
  detailId: DETAIL_ID,
  pageRecord: null,
  attachments: [],
  idempotencyKey: "key-1",
  ...overrides,
})

// Dernier message à l'instant du test : la conversation n'est pas échue pour une fonction qui lit l'horloge réelle.
const seedLiveConversation = (turns: readonly SeedTurn[] = []) =>
  seedConversation({ lastMessageAt: new Date(), turns })

const seedExpiredConversation = (turns: readonly SeedTurn[] = []) =>
  seedConversation({ lastMessageAt: new Date(Date.now() - 30 * DAY_MS), turns })

const agentConversationOf = async (id: string) =>
  (await prisma.assistantConversation.findUniqueOrThrow({ where: { id } })).agentConversationId

beforeEach(async () => {
  await resetDatabase(["AssistantConversation", "AssistantTurn"])
})

afterEach(() => {
  vi.useRealTimers()
})

describe("sendMessage", () => {
  it("opens a conversation with the page context line before the typed text", async () => {
    vi.mocked(startConversation).mockResolvedValueOnce(
      ok(conversationRunOut({ run: agentOsRun({ id: "run-1" }), new_session: true })),
    )

    const result = await sendMessage(firstMessage())

    expect(startConversation).toHaveBeenCalledWith({
      message: `Page ouverte dans l'admin : Leads (/admin/leads), fiche lead ${DETAIL_ID}\n\nQualifie ce lead`,
      attachments: [],
      idempotency_key: "key-1",
    })
    const conversation = await prisma.assistantConversation.findFirstOrThrow()
    expect(conversation).toMatchObject({
      agentConversationId: AGENT_CONVERSATION_ID,
      title: "Qualifie ce lead",
      startPage: "Leads",
    })
    expect(await turnOf("run-1")).toMatchObject({
      conversationId: conversation.id,
      message: "Qualifie ce lead",
      page: "Leads",
      newSession: true,
    })
    expect(result).toEqual({
      ok: true,
      value: { conversationId: conversation.id, runId: "run-1", newSession: true },
    })
  })

  it("names the page record and the kept detail record in the context line sent to agent-os", async () => {
    const id = await seedLiveConversation([{ runId: "run-1", outcome: "DONE" }])
    vi.mocked(sendConversationMessage).mockResolvedValueOnce(
      ok(conversationRunOut({ run: agentOsRun({ id: "run-2" }), new_session: false })),
    )

    await sendMessage(
      firstMessage({
        conversationId: id,
        text: "Résume ce chantier",
        pathname: "/admin/missions/c-1",
        detailId: DETAIL_ID,
        detailEntity: "workstream",
        pageRecord: { id: PAGE_RECORD_ID, entity: "mission" },
      }),
    )

    expect(sendConversationMessage).toHaveBeenCalledWith(
      await agentConversationOf(id),
      expect.objectContaining({
        message: `Page ouverte dans l'admin : Suivi mission (/admin/missions/c-1), fiche mission ${PAGE_RECORD_ID}, fiche workstream ${DETAIL_ID}

Résume ce chantier`,
      }),
    )
  })

  it("sends a next message on the agent-os conversation and records the turn", async () => {
    const id = await seedLiveConversation([{ runId: "run-1", outcome: "DONE" }])
    vi.mocked(sendConversationMessage).mockResolvedValueOnce(
      ok(conversationRunOut({ run: agentOsRun({ id: "run-2" }), new_session: false })),
    )

    const result = await sendMessage(
      firstMessage({ conversationId: id, text: "Et ensuite ?", detailId: null }),
    )

    expect(sendConversationMessage).toHaveBeenCalledWith(await agentConversationOf(id), {
      message: "Page ouverte dans l'admin : Leads (/admin/leads)\n\nEt ensuite ?",
      attachments: [],
      idempotency_key: "key-1",
    })
    expect(await turnOf("run-2")).toMatchObject({
      conversationId: id,
      message: "Et ensuite ?",
      page: "Leads",
      newSession: false,
    })
    expect(result).toEqual({
      ok: true,
      value: { conversationId: id, runId: "run-2", newSession: false },
    })
  })

  it("sends attachments without text, keeps their names in the turn and titles the conversation with them", async () => {
    vi.mocked(startConversation).mockResolvedValueOnce(
      ok(conversationRunOut({ run: agentOsRun({ id: "run-1" }) })),
    )

    await sendMessage(
      firstMessage({
        text: "",
        attachments: [
          { id: ATTACHMENT_1, name: "fiche-acme.pdf" },
          { id: ATTACHMENT_2, name: "capture-acme.png" },
        ],
      }),
    )

    expect(startConversation).toHaveBeenCalledWith({
      message: `Page ouverte dans l'admin : Leads (/admin/leads), fiche lead ${DETAIL_ID}`,
      attachments: [ATTACHMENT_1, ATTACHMENT_2],
      idempotency_key: "key-1",
    })
    expect(await prisma.assistantConversation.findFirstOrThrow()).toMatchObject({
      title: "fiche-acme.pdf, capture-acme.png",
    })
    expect(await turnOf("run-1")).toMatchObject({
      message: "",
      attachmentNames: ["fiche-acme.pdf", "capture-acme.png"],
    })
  })

  it("dates the turn and the last message at the agent-os answer, not at the call", async () => {
    const sentAt = new Date("2026-11-30T09:00:00Z")
    const answeredAt = new Date("2026-11-30T09:00:08Z")
    vi.useFakeTimers({ toFake: ["Date"], now: sentAt })
    vi.mocked(startConversation).mockImplementationOnce(() => {
      vi.setSystemTime(answeredAt)
      return Promise.resolve(ok(conversationRunOut({ run: agentOsRun({ id: "run-1" }) })))
    })

    await sendMessage(firstMessage())

    expect(await turnOf("run-1")).toMatchObject({ createdAt: answeredAt })
    expect(await prisma.assistantConversation.findFirstOrThrow()).toMatchObject({
      lastMessageAt: answeredAt,
    })
  })

  it("records one conversation when the same message is sent again after a lost answer", async () => {
    const started = ok(conversationRunOut({ run: agentOsRun({ id: "run-1" }) }))
    vi.mocked(startConversation).mockResolvedValueOnce(started).mockResolvedValueOnce(started)
    const first = await sendMessage(firstMessage())

    const replay = await sendMessage(firstMessage())

    expect(replay).toEqual(first)
    expect(await prisma.assistantConversation.count()).toBe(1)
  })

  it("refuses a conversation whose last message is 30 days old, without calling agent-os", async () => {
    const id = await seedExpiredConversation()

    const result = await sendMessage(firstMessage({ conversationId: id }))

    expect(result).toEqual({ ok: false, error: { code: "expired" } })
    expect(sendConversationMessage).not.toHaveBeenCalled()
  })

  it("refuses a conversation that no longer exists, without calling agent-os", async () => {
    const result = await sendMessage(firstMessage({ conversationId: UNKNOWN_ID }))

    expect(result).toEqual({ ok: false, error: { code: "gone" } })
    expect(sendConversationMessage).not.toHaveBeenCalled()
  })

  it("refuses a conversation deleted while agent-os accepted the message", async () => {
    const id = await seedLiveConversation([{ runId: "run-1", outcome: "DONE" }])
    vi.mocked(sendConversationMessage).mockImplementationOnce(async () => {
      await deleteConversation(id)
      return ok(conversationRunOut({ run: agentOsRun({ id: "run-2" }) }))
    })

    const result = await sendMessage(firstMessage({ conversationId: id }))

    expect(result).toEqual({ ok: false, error: { code: "gone" } })
    expect(await turnOf("run-2")).toBeNull()
  })

  it("records nothing when agent-os refuses the message", async () => {
    const id = await seedLiveConversation([{ runId: "run-1", outcome: "DONE" }])
    const refusal = rejected("conversation_busy", 409)
    vi.mocked(sendConversationMessage).mockResolvedValueOnce(refusal)

    const result = await sendMessage(firstMessage({ conversationId: id }))

    expect(result).toEqual({ ok: false, error: { code: "agent_os", error: refusal.error } })
    expect(await prisma.assistantTurn.count()).toBe(1)
  })
})

describe("stopActiveTurn", () => {
  it("stops the last unsettled turn", async () => {
    const id = await seedLiveConversation([{ runId: "run-1" }, { runId: "run-2" }])
    vi.mocked(stopRun).mockResolvedValueOnce(ok({ outcome: "interrupted", status: null }))

    const result = await stopActiveTurn(id)

    expect(stopRun).toHaveBeenCalledWith("run-2")
    expect(result).toEqual({ ok: true, value: { runId: "run-2", outcome: "interrupted" } })
  })

  it("stops nothing without calling agent-os when every turn is settled", async () => {
    const id = await seedLiveConversation([{ runId: "run-1", outcome: "DONE" }])

    const result = await stopActiveTurn(id)

    expect(result).toEqual({ ok: true, value: null })
    expect(stopRun).not.toHaveBeenCalled()
  })

  it("refuses a conversation that no longer exists", async () => {
    const result = await stopActiveTurn(UNKNOWN_ID)

    expect(result).toEqual({ ok: false, error: { code: "gone" } })
    expect(stopRun).not.toHaveBeenCalled()
  })

  it("relays the agent-os error of a stop", async () => {
    const id = await seedLiveConversation([{ runId: "run-1" }])
    vi.mocked(stopRun).mockResolvedValueOnce(unreachable())

    const result = await stopActiveTurn(id)

    expect(result).toEqual({
      ok: false,
      error: { code: "agent_os", error: { code: "unreachable" } },
    })
  })
})

describe("stopTurnBeforeDelete", () => {
  it("stops the active turn", async () => {
    const id = await seedLiveConversation([{ runId: "run-1" }])
    vi.mocked(stopRun).mockResolvedValueOnce(ok({ outcome: "interrupted", status: null }))

    const result = await stopTurnBeforeDelete(id)

    expect(result).toEqual({ ok: true, value: { runId: "run-1", outcome: "interrupted" } })
  })

  it("lets the deletion through when agent-os no longer knows the active run", async () => {
    const id = await seedLiveConversation([{ runId: "run-1" }])
    vi.mocked(stopRun).mockResolvedValueOnce(runNotFound())

    const result = await stopTurnBeforeDelete(id)

    expect(result).toEqual({ ok: true, value: null })
  })

  it.each([
    ["a conversation without an active turn", [{ runId: "run-1", outcome: "DONE" as const }]],
    ["a conversation already deleted", null],
  ])("stops nothing for %s, without calling agent-os", async (_label, turns) => {
    const id = turns === null ? UNKNOWN_ID : await seedLiveConversation(turns)

    const result = await stopTurnBeforeDelete(id)

    expect(result).toEqual({ ok: true, value: null })
    expect(stopRun).not.toHaveBeenCalled()
  })

  it("names the run it cannot stop", async () => {
    const id = await seedLiveConversation([{ runId: "run-1" }])
    vi.mocked(stopRun).mockResolvedValueOnce(unreachable())

    const result = await stopTurnBeforeDelete(id)

    expect(result).toEqual({
      ok: false,
      error: { code: "agent_os", error: { code: "unreachable" }, runId: "run-1" },
    })
  })
})

describe("readConversation", () => {
  it("settles each unsettled turn and follows the one still active", async () => {
    const id = await seedLiveConversation([{ runId: "run-1" }, { runId: "run-2" }])
    vi.mocked(settleRunTurn)
      .mockResolvedValueOnce(ok("settled"))
      .mockResolvedValueOnce(ok("active"))

    const result = await readConversation(id)

    expect(settleRunTurn).toHaveBeenCalledWith("run-1")
    expect(settleRunTurn).toHaveBeenCalledWith("run-2")
    expect(result).toEqual({
      ok: true,
      value: objectMatch({ id, startPage: "Leads", activeRunId: "run-2" }),
    })
  })

  it("follows no turn when every turn is settled", async () => {
    const id = await seedLiveConversation([{ runId: "run-1", outcome: "DONE" }])

    const result = await readConversation(id)

    expect(result).toEqual({ ok: true, value: objectMatch({ activeRunId: null }) })
    expect(settleRunTurn).not.toHaveBeenCalled()
  })

  it("refuses an expired conversation without settling its turns", async () => {
    const id = await seedExpiredConversation([{ runId: "run-1" }])

    const result = await readConversation(id)

    expect(result).toEqual({ ok: false, error: { code: "expired" } })
    expect(settleRunTurn).not.toHaveBeenCalled()
  })

  it("refuses a conversation that no longer exists", async () => {
    const result = await readConversation(UNKNOWN_ID)

    expect(result).toEqual({ ok: false, error: { code: "gone" } })
  })

  it("relays the error of a turn it cannot settle", async () => {
    const id = await seedLiveConversation([{ runId: "run-1" }])
    vi.mocked(settleRunTurn).mockResolvedValueOnce(unreachable())

    const result = await readConversation(id)

    expect(result).toEqual({
      ok: false,
      error: { code: "agent_os", error: { code: "unreachable" } },
    })
  })
})
