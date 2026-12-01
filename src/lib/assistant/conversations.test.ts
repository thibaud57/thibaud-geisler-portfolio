import type { RunOut } from "@/generated/agent-os"
import type { RunEvent } from "@/lib/agent-os/run-events"

import {
  assembleReply,
  conversationExpiryCutoff,
  conversationMessageCount,
  isConversationExpired,
  replyExcerpt,
  turnSettlementOf,
} from "./conversations"

const AT = "2026-11-27T10:00:00Z"

const text = (value: string): RunEvent => ({ type: "text", text: value, at: AT })

const tool = (phase: "started" | "finished"): RunEvent => ({
  type: "tool",
  callId: "call-1",
  name: "crm_create",
  phase,
  isError: null,
  at: AT,
})

const status = (value: RunOut["status"]): RunEvent => ({
  type: "status",
  status: value,
  failureReason: null,
  at: AT,
})

const question: RunEvent = {
  type: "question",
  questions: [{ question: "Lequel ?", header: "Choix", options: [], multiSelect: false }],
  at: AT,
}

describe("assembleReply", () => {
  it("joins split text blocks as they come and separates text around a tool call", () => {
    const events = [
      text("Je cherche Ac"),
      text("me."),
      tool("started"),
      tool("finished"),
      text("Lead créé."),
    ]

    const reply = assembleReply(events)

    expect(reply).toBe("Je cherche Acme.\n\nLead créé.")
  })

  it("returns an empty string when no text came", () => {
    const events = [status("running"), tool("started"), tool("finished")]

    const reply = assembleReply(events)

    expect(reply).toBe("")
  })

  it.each([
    ["a status", status("waiting")],
    ["a question", question],
  ])("separates the text around %s with a blank line", (_label, between) => {
    const events = [text("Avant."), between, text("Après.")]

    const reply = assembleReply(events)

    expect(reply).toBe("Avant.\n\nAprès.")
  })

  it("ignores the events before the first text", () => {
    const events = [status("running"), tool("started"), text("Bonjour.")]

    const reply = assembleReply(events)

    expect(reply).toBe("Bonjour.")
  })
})

describe("conversationExpiryCutoff", () => {
  it("returns the instant thirty days before now", () => {
    const cutoff = conversationExpiryCutoff(new Date("2026-11-27T10:00:00Z"))

    expect(cutoff).toEqual(new Date("2026-10-28T10:00:00Z"))
  })
})

describe("isConversationExpired", () => {
  it.each([
    ["2026-10-28T10:00:00Z", true],
    ["2026-10-28T10:00:01Z", false],
  ])("tells whether a conversation last written on %s has expired", (lastMessageAt, expired) => {
    const result = isConversationExpired(new Date(lastMessageAt), new Date("2026-11-27T10:00:00Z"))

    expect(result).toBe(expired)
  })
})

describe("conversationMessageCount", () => {
  it("counts one message per turn plus one reply per turn that has one", () => {
    const turns = [{ reply: "a" }, { reply: "" }, { reply: null }]

    const count = conversationMessageCount(turns)

    expect(count).toBe(4)
  })
})

describe("replyExcerpt", () => {
  it("strips emphasis, headings and link targets and folds blanks", () => {
    const markdown =
      "Quatre candidats. Je les garde en **leads outbound** et [la liste](https://example.com).\n\n## Suite"

    const excerpt = replyExcerpt(markdown)

    expect(excerpt).toBe("Quatre candidats. Je les garde en leads outbound et la liste. Suite")
  })

  it("strips inline code marks and list markers", () => {
    const markdown = "- Créer `Acme`\n* Relancer\n1. Clôturer"

    const excerpt = replyExcerpt(markdown)

    expect(excerpt).toBe("Créer Acme Relancer Clôturer")
  })
})

describe("turnSettlementOf", () => {
  it.each<RunOut["status"]>(["queued", "running", "waiting"])(
    "returns null while the run is %s",
    (runStatus) => {
      const result = turnSettlementOf({
        status: runStatus,
        failure_reason: null,
        quota_resets_at: null,
      })

      expect(result).toBeNull()
    },
  )

  it("settles a done run as DONE", () => {
    const result = turnSettlementOf({ status: "done", failure_reason: null, quota_resets_at: null })

    expect(result).toEqual({ outcome: "DONE", failureReason: null, quotaResetsAt: null })
  })

  it("settles an interrupted run as INTERRUPTED", () => {
    const result = turnSettlementOf({
      status: "interrupted",
      failure_reason: null,
      quota_resets_at: null,
    })

    expect(result).toEqual({ outcome: "INTERRUPTED", failureReason: null, quotaResetsAt: null })
  })

  it("keeps the failure reason and the quota reset date of a failed run", () => {
    const result = turnSettlementOf({
      status: "failed",
      failure_reason: "quota_exhausted",
      quota_resets_at: "2026-11-27T13:00:00Z",
    })

    expect(result).toEqual({
      outcome: "FAILED",
      failureReason: "quota_exhausted",
      quotaResetsAt: new Date("2026-11-27T13:00:00Z"),
    })
  })
})
