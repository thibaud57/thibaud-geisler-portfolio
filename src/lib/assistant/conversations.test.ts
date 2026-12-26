import type { RunOut } from "@/generated/agent-os"
import type { RunEvent } from "@/lib/agent-os/run-events"
import { text as textEntry, tool as toolEntry } from "@/testing/thread-entries"

import {
  assembleReply,
  conversationExpiryCutoff,
  conversationMessageCount,
  isConversationExpired,
  replyExcerpt,
  turnSettlementOf,
} from "./conversations"

const AT = "2026-11-27T10:00:00Z"

const text = (value: string, startsMessage = false): RunEvent =>
  textEntry("run-1", value, startsMessage).event

const tool = (phase: "started" | "finished"): RunEvent => toolEntry("run-1", "call-1", phase).event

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
  it.each([
    [
      "joins split text blocks as they come and separates text around a tool call",
      [text("Je cherche Ac"), text("me."), tool("started"), tool("finished"), text("Lead créé.")],
      "Je cherche Acme.\n\nLead créé.",
    ],
    [
      "separates two messages that follow each other with a blank line",
      [text("Je lis la ", true), text("fiche."), text("Lead créé.", true)],
      "Je lis la fiche.\n\nLead créé.",
    ],
    [
      "returns an empty string when no text came",
      [status("running"), tool("started"), tool("finished")],
      "",
    ],
    [
      "ignores the events before the first text",
      [status("running"), tool("started"), text("Bonjour.")],
      "Bonjour.",
    ],
  ])("%s", (_label, events, expected) => {
    const reply = assembleReply(events)

    expect(reply).toBe(expected)
  })

  it.each([
    ["a status", status("waiting")],
    ["a question", question],
  ])("separates the text around %s with a blank line", (_label, between) => {
    const events = [text("Avant."), between, text("Après.")]

    const reply = assembleReply(events)

    expect(reply).toBe("Avant.\n\nAprès.")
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
  it.each([
    [
      "strips emphasis, headings and link targets and folds blanks",
      "Quatre candidats. Je les garde en **leads outbound** et [la liste](https://example.com).\n\n## Suite",
      "Quatre candidats. Je les garde en leads outbound et la liste. Suite",
    ],
    [
      "strips inline code marks and list markers",
      "- Créer `Acme`\n* Relancer\n1. Clôturer",
      "Créer Acme Relancer Clôturer",
    ],
  ])("%s", (_label, markdown, expected) => {
    const excerpt = replyExcerpt(markdown)

    expect(excerpt).toBe(expected)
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

  it.each([
    {
      said: "settles a done run as DONE",
      run: { status: "done", failure_reason: null, quota_resets_at: null },
      settled: { outcome: "DONE", failureReason: null, quotaResetsAt: null },
    },
    {
      said: "settles an interrupted run as INTERRUPTED",
      run: { status: "interrupted", failure_reason: null, quota_resets_at: null },
      settled: { outcome: "INTERRUPTED", failureReason: null, quotaResetsAt: null },
    },
    {
      said: "keeps the failure reason and the quota reset date of a failed run",
      run: {
        status: "failed",
        failure_reason: "quota_exhausted",
        quota_resets_at: "2026-11-27T13:00:00Z",
      },
      settled: {
        outcome: "FAILED",
        failureReason: "quota_exhausted",
        quotaResetsAt: new Date("2026-11-27T13:00:00Z"),
      },
    },
  ] as const)("$said", ({ run, settled }) => {
    const result = turnSettlementOf(run)

    expect(result).toEqual(settled)
  })
})
