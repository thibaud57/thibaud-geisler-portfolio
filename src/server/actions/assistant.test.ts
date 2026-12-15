import { describe, expect, it, vi } from "vitest"

const { log } = vi.hoisted(() => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }))

vi.mock("next/headers", () => ({ headers: vi.fn(() => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/logger", () => ({ logger: { child: vi.fn(() => log) } }))
vi.mock("@/lib/get-current-user", () => ({ getCurrentUser: vi.fn() }))
vi.mock("@/server/assistant/turns", () => ({
  sendMessage: vi.fn(),
  stopActiveTurn: vi.fn(),
  stopTurnBeforeDelete: vi.fn(),
  readConversation: vi.fn(),
}))
vi.mock("@/server/assistant/conversations", () => ({ deleteConversation: vi.fn() }))
vi.mock("@/server/assistant/settle", () => ({ settleRunTurn: vi.fn() }))

import { revalidatePath } from "next/cache"

import { ADMIN_CONVERSATIONS_PATH } from "@/lib/admin/routes"
import { formatShortDateTime } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { assistantConversationIdSchema } from "@/lib/ids"
import type { AgentOsError } from "@/server/agent-os/errors"
import { deleteConversation } from "@/server/assistant/conversations"
import { settleRunTurn } from "@/server/assistant/settle"
import {
  readConversation,
  sendMessage,
  stopActiveTurn,
  stopTurnBeforeDelete,
  type AssistantConversationView,
} from "@/server/assistant/turns"
import { fail, ok } from "@/server/result"
import {
  ATTACHMENT_ID as ATTACHMENT_1,
  QUOTA_RESETS_AT,
  quota,
  rejected,
  unreachable,
} from "@/testing/agent-os-fixtures"
import { DETAIL_ID } from "@/testing/assistant-fixtures"

import {
  deleteAssistantConversation,
  readAssistantConversation,
  sendAssistantMessage,
  settleAssistantTurn,
  stopAssistantTurn,
} from "./assistant"

const CONVERSATION_ID = assistantConversationIdSchema.parse("0192f2c0-0000-7000-8000-000000000001")
const RUN_1 = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b21"
const UNREACHABLE_MESSAGE = "agent-os ne répond pas, réessayez plus tard"
const QUOTA_MESSAGE = `Quota atteint, reprise possible le ${formatShortDateTime(QUOTA_RESETS_AT)}`
const EXPIRED_MESSAGE = "Cette conversation a expiré"
const GONE_MESSAGE = "Cette conversation n'existe plus"

const firstMessage = (overrides: Partial<Parameters<typeof sendAssistantMessage>[0]> = {}) => ({
  conversationId: null,
  text: "Qualifie ce lead",
  pathname: "/admin/leads",
  detailId: DETAIL_ID,
  pageRecord: null,
  attachments: [],
  idempotencyKey: "key-1",
  ...overrides,
})

const view = (): AssistantConversationView => ({
  id: CONVERSATION_ID,
  startPage: "Leads",
  turns: [],
  activeRunId: RUN_1,
})

const gone = () => fail({ code: "gone" as const })
const expired = () => fail({ code: "expired" as const })
const agentOsFailure = (refused: { readonly error: AgentOsError }) =>
  fail({ code: "agent_os" as const, error: refused.error })

describe("sendAssistantMessage", () => {
  it("sends the parsed message and answers with the recorded conversation and run", async () => {
    vi.mocked(sendMessage).mockResolvedValueOnce(
      ok({ conversationId: CONVERSATION_ID, runId: RUN_1, newSession: true }),
    )

    const result = await sendAssistantMessage(firstMessage({ text: "  Qualifie ce lead \n" }))

    expect(sendMessage).toHaveBeenCalledWith(firstMessage())
    expect(result).toEqual({ ok: true, value: { conversationId: CONVERSATION_ID, runId: RUN_1 } })
  })

  it("revalidates the conversations and logs the send, never the text", async () => {
    vi.mocked(sendMessage).mockResolvedValueOnce(
      ok({ conversationId: CONVERSATION_ID, runId: RUN_1, newSession: true }),
    )

    await sendAssistantMessage(firstMessage())

    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_CONVERSATIONS_PATH)
    expect(log.info).toHaveBeenCalledWith({
      event: "assistant:message_sent",
      conversationId: CONVERSATION_ID,
      runId: RUN_1,
      newSession: true,
    })
  })

  it.each([
    ["a conversation that no longer exists", gone(), "gone", GONE_MESSAGE],
    ["an expired conversation", expired(), "expired", EXPIRED_MESSAGE],
    [
      "a turn already running",
      agentOsFailure(rejected("conversation_busy", 409)),
      "agent_os",
      "Un tour est déjà en cours dans cette conversation",
    ],
    [
      "a conversation unknown to agent-os",
      agentOsFailure(rejected("conversation_not_found", 404)),
      "agent_os",
      "Cette conversation n'existe plus côté agent-os : commencez-en une nouvelle",
    ],
    [
      "an attachment already bound or gone",
      agentOsFailure(rejected("attachment_unavailable", 409)),
      "attachment_unavailable",
      "Une pièce jointe n'est plus disponible : joignez-la de nouveau",
    ],
    ["a quota refusal", agentOsFailure(quota()), "agent_os", QUOTA_MESSAGE],
    ["an unreachable agent-os", agentOsFailure(unreachable()), "agent_os", UNREACHABLE_MESSAGE],
  ])("renders %s and revalidates nothing", async (_label, refusal, reason, message) => {
    vi.mocked(sendMessage).mockResolvedValueOnce(refusal)

    const result = await sendAssistantMessage(firstMessage({ conversationId: CONVERSATION_ID }))

    expect(result).toEqual({ ok: false, reason, message })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("refuses an empty text with its message, without sending", async () => {
    const result = await sendAssistantMessage(firstMessage({ text: "  \n " }))

    expect(result).toEqual({ ok: false, reason: "invalid_request", message: "Le message est vide" })
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it.each([
    ["an idempotency key agent-os would refuse", { idempotencyKey: "key with spaces" }],
    ["a page outside the admin", { pathname: "/projets" }],
    ["an empty conversation id", { conversationId: "" }],
    [
      "the same attachment twice",
      {
        attachments: [
          { id: ATTACHMENT_1, name: "fiche-acme.pdf" },
          { id: ATTACHMENT_1, name: "fiche-acme.pdf" },
        ],
      },
    ],
    [
      "more than five attachments",
      {
        attachments: Array.from({ length: 6 }, (_, index) => ({
          id: `0193a8f0-0000-7000-8000-00000000000${index}`,
          name: `fiche-acme-${index}.pdf`,
        })),
      },
    ],
  ])("refuses %s without sending", async (_label, overrides) => {
    const result = await sendAssistantMessage(firstMessage(overrides))

    expect(result).toEqual({ ok: false, reason: "invalid_request", message: "Demande invalide" })
    expect(sendMessage).not.toHaveBeenCalled()
  })
})

describe("stopAssistantTurn", () => {
  it("relays the outcome of the stopped turn and logs it", async () => {
    vi.mocked(stopActiveTurn).mockResolvedValueOnce(ok({ runId: RUN_1, outcome: "interrupted" }))

    const result = await stopAssistantTurn(CONVERSATION_ID)

    expect(stopActiveTurn).toHaveBeenCalledWith(CONVERSATION_ID)
    expect(result).toEqual({ ok: true, value: { outcome: "interrupted" } })
    expect(log.info).toHaveBeenCalledWith({
      event: "assistant:turn_stopped",
      runId: RUN_1,
      outcome: "interrupted",
    })
  })

  it("answers already finished when no turn is active", async () => {
    vi.mocked(stopActiveTurn).mockResolvedValueOnce(ok(null))

    const result = await stopAssistantTurn(CONVERSATION_ID)

    expect(result).toEqual({ ok: true, value: { outcome: "already_finished" } })
    expect(log.info).not.toHaveBeenCalled()
  })

  it.each([
    ["a conversation that no longer exists", gone(), "gone", GONE_MESSAGE],
    ["an unreachable agent-os", agentOsFailure(unreachable()), "agent_os", UNREACHABLE_MESSAGE],
  ])("renders %s", async (_label, refusal, reason, message) => {
    vi.mocked(stopActiveTurn).mockResolvedValueOnce(refusal)

    const result = await stopAssistantTurn(CONVERSATION_ID)

    expect(result).toEqual({ ok: false, reason, message })
  })
})

describe("settleAssistantTurn", () => {
  it("relays the settlement of the run", async () => {
    vi.mocked(settleRunTurn).mockResolvedValueOnce(ok("settled"))

    const result = await settleAssistantTurn(RUN_1)

    expect(settleRunTurn).toHaveBeenCalledWith(RUN_1)
    expect(result).toEqual({ ok: true, value: null })
  })

  it("renders the unreachable message", async () => {
    vi.mocked(settleRunTurn).mockResolvedValueOnce(unreachable())

    const result = await settleAssistantTurn(RUN_1)

    expect(result).toEqual({ ok: false, reason: "agent_os", message: UNREACHABLE_MESSAGE })
  })

  it("refuses a run id that is not a uuid, without settling", async () => {
    const result = await settleAssistantTurn("../runs")

    expect(result).toEqual({ ok: false, reason: "invalid_request", message: "Demande invalide" })
    expect(settleRunTurn).not.toHaveBeenCalled()
  })
})

describe("readAssistantConversation", () => {
  it("relays the conversation with the turn to follow", async () => {
    vi.mocked(readConversation).mockResolvedValueOnce(ok(view()))

    const result = await readAssistantConversation(CONVERSATION_ID)

    expect(readConversation).toHaveBeenCalledWith(CONVERSATION_ID)
    expect(result).toEqual({ ok: true, value: view() })
  })

  it.each([
    ["an expired conversation", expired(), "expired", EXPIRED_MESSAGE],
    ["a conversation that no longer exists", gone(), "gone", GONE_MESSAGE],
    ["a turn it cannot settle", agentOsFailure(unreachable()), "agent_os", UNREACHABLE_MESSAGE],
  ])("renders %s", async (_label, refusal, reason, message) => {
    vi.mocked(readConversation).mockResolvedValueOnce(refusal)

    const result = await readAssistantConversation(CONVERSATION_ID)

    expect(result).toEqual({ ok: false, reason, message })
  })
})

describe("deleteAssistantConversation", () => {
  it("stops the active turn, then deletes the conversation", async () => {
    vi.mocked(stopTurnBeforeDelete).mockResolvedValueOnce(
      ok({ runId: RUN_1, outcome: "interrupted" }),
    )

    const result = await deleteAssistantConversation(CONVERSATION_ID)

    expect(result).toEqual({ status: "deleted" })
    expect(deleteConversation).toHaveBeenCalledWith(CONVERSATION_ID)
    expect(vi.mocked(stopTurnBeforeDelete).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(deleteConversation).mock.invocationCallOrder[0] ?? 0,
    )
    expect(revalidatePath).toHaveBeenCalledWith(ADMIN_CONVERSATIONS_PATH)
    expect(log.info).toHaveBeenCalledWith({
      event: "assistant:turn_stopped",
      runId: RUN_1,
      outcome: "interrupted",
    })
    expect(log.info).toHaveBeenCalledWith({
      event: "assistant:conversation_deleted",
      conversationId: CONVERSATION_ID,
    })
  })

  it("deletes a conversation without a turn to stop and logs no stop", async () => {
    vi.mocked(stopTurnBeforeDelete).mockResolvedValueOnce(ok(null))

    const result = await deleteAssistantConversation(CONVERSATION_ID)

    expect(result).toEqual({ status: "deleted" })
    expect(deleteConversation).toHaveBeenCalledWith(CONVERSATION_ID)
    expect(log.info).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: "assistant:turn_stopped" }),
    )
  })

  it("deletes nothing when the active turn cannot be stopped and says why", async () => {
    vi.mocked(stopTurnBeforeDelete).mockResolvedValueOnce(
      fail({ code: "agent_os", error: { code: "unreachable" }, runId: RUN_1 }),
    )

    const result = await deleteAssistantConversation(CONVERSATION_ID)

    expect(result).toEqual({ status: "denied", reason: UNREACHABLE_MESSAGE })
    expect(deleteConversation).not.toHaveBeenCalled()
    expect(log.error).toHaveBeenCalledWith({
      event: "assistant:conversation_delete_failed",
      conversationId: CONVERSATION_ID,
      runId: RUN_1,
      cause: "unreachable",
    })
  })

  it("refuses an empty conversation id without deleting", async () => {
    const result = await deleteAssistantConversation("")

    expect(result).toEqual({ status: "failed" })
    expect(deleteConversation).not.toHaveBeenCalled()
  })
})

describe("authentication", () => {
  it("calls no domain function when the session is refused", async () => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error("unauthorized"))

    const calls = [
      sendAssistantMessage(firstMessage()),
      stopAssistantTurn(CONVERSATION_ID),
      settleAssistantTurn(RUN_1),
      readAssistantConversation(CONVERSATION_ID),
      deleteAssistantConversation(CONVERSATION_ID),
    ]

    for (const call of calls) await expect(call).rejects.toThrow("unauthorized")
    const guarded = [
      sendMessage,
      stopActiveTurn,
      settleRunTurn,
      readConversation,
      stopTurnBeforeDelete,
      deleteConversation,
    ]
    for (const fn of guarded) {
      expect(fn).not.toHaveBeenCalled()
    }
    vi.mocked(getCurrentUser).mockReset()
  })
})
