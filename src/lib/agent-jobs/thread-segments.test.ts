import { DEV_CARD_STATUS_TEXTS } from "@/lib/dev/card-runs"
import {
  agent,
  answer,
  answerWhich,
  askWhich,
  choice,
  message,
  question,
  status,
  text,
  WHICH,
} from "@/testing/thread-entries"

import { isPromptItem, promptCardKeyOf, reduceThread, type ThreadItem } from "./thread"
import { segmentsOf } from "./thread-segments"

const DEV_CONTEXT = { quotaResetsAt: null, statusTexts: DEV_CARD_STATUS_TEXTS }
const askedAgain = [
  status("run-1", "waiting"),
  askWhich,
  answerWhich,
  status("run-1", "running"),
  askWhich,
  status("run-1", "waiting"),
]

const written: ThreadItem = { kind: "text", markdown: "Je lis la spec." }
const shown: ThreadItem = { kind: "image", runId: "run-1", attachmentId: "image-1", caption: "" }
const asked: ThreadItem = {
  kind: "questionnaire",
  questions: [choice("Capture", [], WHICH)],
  answers: null,
}

const ownerTurn = (): ThreadItem => ({
  kind: "owner",
  runId: "run-1",
  text: "Garde Acme",
  attachments: [],
})

const kindsOf = (segments: ReturnType<typeof segmentsOf>) =>
  segments.map((segment) =>
    segment.kind === "message" ? segment.entries.map(({ item }) => item.kind) : segment.item.kind,
  )

const keysOf = (segments: ReturnType<typeof segmentsOf>) => segments.map(({ key }) => key)

const cardKeysOf = (items: readonly ThreadItem[]) =>
  items.flatMap((item) => (isPromptItem(item) ? [promptCardKeyOf(item)] : []))

describe("segmentsOf", () => {
  it("gathers the pieces of a turn in one message", () => {
    const segments = segmentsOf([written, asked, { kind: "telegram" }])

    expect(kindsOf(segments)).toEqual([["text", "questionnaire"], "telegram"])
  })

  it("gives an owner turn its own segment", () => {
    const owner = ownerTurn()

    const segments = segmentsOf([written, owner, written])

    expect(kindsOf(segments)).toEqual([["text"], "owner", ["text"]])
  })

  it("keeps the key of an owner turn when a line above it disappears", () => {
    const owner = ownerTurn()
    const before = keysOf(segmentsOf([{ kind: "telegram" }, shown, owner]))

    const after = keysOf(segmentsOf([owner]))

    expect(after).toEqual(before.slice(2))
  })
})

describe("reduceThread", () => {
  it("reads a whole dev chain through the common reducer", () => {
    const entries = [
      status("run-1", "running"),
      text("run-1", "Je lis la spec.", true),
      agent("run-1", "agent-1", "started"),
      status("run-1", "done"),
      message("run-2", "Corrige la revue"),
      status("run-2", "running"),
      text("run-2", "Je corrige la revue.", true),
      question("run-2", choice("Capture", ["Première", "Seconde"], WHICH)),
      status("run-2", "waiting"),
      answer("run-2", { [WHICH]: { kind: "text", text: "Garde la première" } }),
      status("run-2", "queued"),
    ]

    const thread = reduceThread(entries, DEV_CONTEXT)

    expect(thread.items).toMatchObject([
      { kind: "text", markdown: "Je lis la spec." },
      { kind: "steps", steps: [{ id: "agent-1" }] },
      { kind: "owner", text: "Corrige la revue" },
      { kind: "text", markdown: "Je corrige la revue." },
      { kind: "questionnaire" },
      { kind: "owner", text: "Garde la première" },
      { kind: "status", status: "queued", text: DEV_CARD_STATUS_TEXTS.queued },
    ])
  })
})

describe("promptCardKeyOf", () => {
  it("tells apart two identical questions of a thread", () => {
    const thread = reduceThread(askedAgain, { quotaResetsAt: null })

    const cards = cardKeysOf(thread.items)

    expect(new Set(cards).size).toBe(2)
  })
})
