import { DEV_CARD_STATUS_TEXTS } from "@/lib/dev/card-runs"
import { reduceDevThread } from "@/lib/dev/run-thread"
import { answerWhich, askWhich, choice, status, WHICH } from "@/testing/thread-entries"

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

const listed: ThreadItem = { kind: "tasks", tasks: [], startedAt: null, endedAt: null }
const written: ThreadItem = { kind: "text", markdown: "Je lis la spec." }
const shown: ThreadItem = { kind: "image", runId: "run-1", attachmentId: "image-1", caption: "" }
const asked: ThreadItem = { kind: "questionnaire", questions: [choice("Capture", [], WHICH)] }

const kindsOf = (segments: ReturnType<typeof segmentsOf>) =>
  segments.map((segment) =>
    segment.kind === "marker" ? segment.item.kind : segment.entries.map(({ item }) => item.kind),
  )

const keysOf = (segments: ReturnType<typeof segmentsOf>) => segments.map(({ key }) => key)

const cardKeysOf = (items: readonly ThreadItem[]) =>
  items.flatMap((item) => (isPromptItem(item) ? [promptCardKeyOf(item)] : []))

describe("segmentsOf", () => {
  it("gathers the pieces of a turn in one message", () => {
    const segments = segmentsOf([written, asked, { kind: "telegram" }])

    expect(kindsOf(segments)).toEqual([["text", "questionnaire"], "telegram"])
  })

  it("sets each standalone kind apart from the rest of the turn", () => {
    const segments = segmentsOf([listed, written, shown, asked], ["tasks", "questionnaire"])

    expect(kindsOf(segments)).toEqual([["tasks"], ["text", "image"], ["questionnaire"]])
  })

  it("keeps the key of a message when a standalone item appears above it", () => {
    const before = keysOf(segmentsOf([written], ["tasks"]))

    const after = keysOf(segmentsOf([listed, written], ["tasks"]))

    expect(after.slice(1)).toEqual(before)
  })
})

describe("promptCardKeyOf", () => {
  it("tells apart two identical questions of a job thread", () => {
    const thread = reduceThread(askedAgain, { quotaResetsAt: null })

    const cards = cardKeysOf(thread.items)

    expect(new Set(cards).size).toBe(2)
  })

  it("gives a dev question asked again another key than the answered one", () => {
    const first = reduceDevThread(askedAgain.slice(0, 2), DEV_CONTEXT)

    const again = reduceDevThread(askedAgain, DEV_CONTEXT)

    expect(cardKeysOf(again.items)).toHaveLength(1)
    expect(cardKeysOf(again.items)).not.toEqual(cardKeysOf(first.items))
  })
})
