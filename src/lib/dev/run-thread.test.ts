import type { Thread } from "@/lib/agent-jobs/thread"
import { formatShortDateTime } from "@/lib/date-time"
import {
  agent,
  answerWhich,
  askWhich,
  WHICH,
  approval,
  decision,
  image,
  status,
  task,
  text,
  todo,
} from "@/testing/thread-entries"

import { DEV_CARD_STATUS_TEXTS } from "./card-runs"
import { reduceDevThread } from "./run-thread"

const NO_QUOTA = { quotaResetsAt: null, statusTexts: DEV_CARD_STATUS_TEXTS }
const AT_10_00 = "2026-11-30T10:00:00.000Z"
const AT_10_14 = "2026-11-30T10:14:00.000Z"
const AT_11_42 = "2026-11-30T11:42:00.000Z"

const messagesOf = (thread: Thread) =>
  thread.items.flatMap((item) => (item.kind === "text" ? [item.markdown] : []))

const agentsOf = (thread: Thread) =>
  thread.items.flatMap((item) => (item.kind === "agents" ? item.agents : []))

const imagesOf = (thread: Thread) =>
  thread.items.flatMap((item) => (item.kind === "image" ? [item.attachmentId] : []))

describe("reduceDevThread", () => {
  it("returns the tasks, sub-agents, message, images, question and Telegram in that order", () => {
    const entries = [
      status("run-1", "queued"),
      status("run-1", "running"),
      image("run-1", "image-1"),
      agent("run-1", "agent-1", "started"),
      text("run-1", "Deux écrans au choix.", true),
      agent("run-1", "agent-2", "started"),
      todo("run-1", task("Task 1", "in_progress")),
      askWhich,
      status("run-1", "waiting"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual([
      "tasks",
      "agents",
      "text",
      "image",
      "questionnaire",
      "telegram",
    ])
    expect(agentsOf(thread).map(({ id }) => id)).toEqual(["agent-1", "agent-2"])
  })

  it("puts the status line of a failed run last", () => {
    const entries = [
      status("run-1", "running"),
      todo("run-1", task("Task 1", "in_progress")),
      text("run-1", "Je pousse la branche.", true),
      status("run-1", "failed", "worker_lost"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["tasks", "text", "status"])
  })

  it("shows nothing of the previous session while the run is queued again", () => {
    const entries = [
      status("run-1", "running"),
      todo("run-1", task("Task 1", "in_progress")),
      agent("run-1", "agent-1", "started"),
      text("run-1", "Je pousse la branche.", true),
      image("run-1", "image-1"),
      status("run-1", "failed", "worker_lost"),
      status("run-1", "queued"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["tasks", "status"])
  })

  it("shows no task at work while a retried run waits in the queue", () => {
    const entries = [
      status("run-1", "running"),
      todo("run-1", task("Task 1", "completed"), task("Task 2", "in_progress")),
      status("run-1", "failed", "worker_lost"),
      status("run-1", "queued"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.tasks.map((item) => item.state)).toEqual(["done", "pending"])
  })

  it("shows only the last run of a chain", () => {
    const entries = [
      status("run-1", "running", null, AT_10_00),
      todo("run-1", task("Task 1", "completed")),
      agent("run-1", "agent-1", "started"),
      text("run-1", "Branche poussée.", true),
      status("run-1", "done", null, AT_10_14),
      status("run-2", "running", null, AT_11_42),
      todo("run-2", task("Task 2", "in_progress")),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.items).toMatchObject([
      { kind: "tasks", tasks: [{ label: "Task 2" }], startedAt: AT_11_42, endedAt: null },
    ])
  })

  it("offers no follow-up on a finished run", () => {
    const entries = [status("run-1", "running"), status("run-1", "done")]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "none" })
  })

  it("keeps the image of a question asked after an approval", () => {
    const entries = [
      status("run-1", "running"),
      image("run-1", "image-1"),
      approval("run-1", "approval-1"),
      status("run-1", "waiting"),
      decision("run-1", "approval-1", "approve"),
      status("run-1", "running"),
      askWhich,
      status("run-1", "waiting"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(imagesOf(thread)).toEqual(["image-1"])
  })

  it("replaces the whole task list at each event", () => {
    const entries = [
      status("run-1", "running"),
      todo("run-1", task("Task 1", "in_progress", AT_10_00), task("Task 2")),
      todo("run-1", task("Task 1", "completed", AT_10_00, AT_10_14), task("Task 3")),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.tasks).toEqual([
      { label: "Task 1", state: "done", durationMs: 14 * 60_000 },
      { label: "Task 3", state: "pending", durationMs: null },
    ])
    expect(thread.items[0]).toMatchObject({ kind: "tasks", tasks: thread.tasks })
  })

  it("clears the list when a retry starts a new session", () => {
    const entries = [
      status("run-1", "running"),
      todo("run-1", task("Task 1", "in_progress")),
      status("run-1", "failed", "worker_lost"),
      status("run-1", "queued"),
      todo("run-1"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.tasks).toEqual([])
    expect(thread.items.map((item) => item.kind)).toEqual(["status"])
  })

  it.each([
    ["failed", "error"],
    ["interrupted", "stopped"],
  ] as const)(
    "marks the running task as failed when the run fails, stopped when it is stopped (%s)",
    (final, state) => {
      const entries = [
        status("run-1", "running"),
        todo("run-1", task("Task 1", "in_progress"), task("Task 2")),
        status("run-1", final),
      ]

      const thread = reduceDevThread(entries, NO_QUOTA)

      expect(thread.tasks.map((item) => item.state)).toEqual([state, "pending"])
    },
  )

  it("reads the tasks and sub-agents again once a retry starts the run over", () => {
    const entries = [
      status("run-1", "running"),
      todo("run-1", task("Task 1", "in_progress")),
      agent("run-1", "agent-1", "started"),
      status("run-1", "failed", "worker_lost"),
      status("run-1", "queued"),
      status("run-1", "running"),
      agent("run-1", "agent-2", "started"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.tasks.map((item) => item.state)).toEqual(["running"])
    expect(agentsOf(thread).map(({ state }) => state)).toEqual(["stopped", "running"])
  })

  it.each([
    ["is still running", [], null],
    ["is done", [status("run-1", "done", null, AT_11_42)], AT_11_42],
    ["has failed", [status("run-1", "failed", null, AT_11_42)], AT_11_42],
    ["was stopped", [status("run-1", "interrupted", null, AT_11_42)], AT_11_42],
    [
      "starts over after a failure",
      [status("run-1", "failed", null, AT_10_14), status("run-1", "running", null, AT_11_42)],
      null,
    ],
  ])("tells when the run first ran and when it ended if it %s", (_label, later, endedAt) => {
    const entries = [
      status("run-1", "queued"),
      status("run-1", "running", null, AT_10_00),
      todo("run-1", task("Task 1")),
      ...later,
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.items[0]).toMatchObject({ kind: "tasks", startedAt: AT_10_00, endedAt })
  })

  it("keeps the last message only", () => {
    const entries = [
      text("run-1", "Je lis la spec.", true),
      text("run-1", "Je lance les tests.", true),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(messagesOf(thread)).toEqual(["Je lance les tests."])
  })

  it("appends a text that starts no message", () => {
    const entries = [
      text("run-1", "Je lance", true),
      agent("run-1", "agent-1", "started"),
      text("run-1", " les tests."),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(messagesOf(thread)).toEqual(["Je lance les tests."])
  })

  it("does not let a blank block replace the last message", () => {
    const entries = [text("run-1", "Je lis la spec.", true), text("run-1", "\n\n", true)]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(messagesOf(thread)).toEqual(["Je lis la spec."])
  })

  it.each([
    ["shown before the question", [image("run-1", "image-1"), askWhich], ["image-1"]],
    ["of an answered question", [image("run-1", "image-1"), askWhich, answerWhich], []],
  ])("keeps an image until its question is answered: %s", (_label, entries, expected) => {
    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(imagesOf(thread)).toEqual(expected)
  })

  it("gives a finished agent its duration and closes the agents of a finished run", () => {
    const entries = [
      status("run-1", "running"),
      agent("run-1", "agent-1", "started", AT_10_00),
      agent("run-1", "agent-2", "started", AT_10_00),
      agent("run-1", "agent-1", "finished", AT_10_14, false),
      status("run-1", "done"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(agentsOf(thread)).toEqual([
      { id: "agent-1", label: "Revue agent-1", state: "done", durationMs: 14 * 60_000 },
      { id: "agent-2", label: "Revue agent-2", state: "done", durationMs: null },
    ])
  })

  it.each(["failed", "interrupted"] as const)(
    "dims an agent without end event when the run is %s",
    (final) => {
      const entries = [
        status("run-1", "running"),
        agent("run-1", "agent-1", "started"),
        status("run-1", final),
      ]

      const thread = reduceDevThread(entries, NO_QUOTA)

      expect(agentsOf(thread).map((item) => item.state)).toEqual(["stopped"])
    },
  )

  it.each([
    ["a question", [askWhich, answerWhich]],
    ["an approval", [approval("run-1", "approval-1"), decision("run-1", "approval-1", "deny")]],
  ])("closes a question answered here or elsewhere: %s", (_label, exchange) => {
    const entries = [status("run-1", "waiting"), ...exchange]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "none" })
    expect(thread.items).toEqual([])
  })

  it("keeps a second question with the same text open", () => {
    const entries = [
      status("run-1", "waiting"),
      askWhich,
      answerWhich,
      status("run-1", "running"),
      askWhich,
      status("run-1", "waiting"),
    ]

    const thread = reduceDevThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "question", question: WHICH })
    expect(thread.items.map((item) => item.kind)).toEqual(["questionnaire", "telegram"])
  })

  it.each([
    ["queued", "En file : il démarre dès qu'une place se libère sur le worker dev"],
    [
      "failed",
      `Échec · quota atteint, reprise possible le ${formatShortDateTime(new Date(AT_11_42))} · relancez ou abandonnez depuis la carte`,
    ],
    ["interrupted", "Arrêté depuis l'admin · relancez ou abandonnez depuis la carte"],
  ] as const)("writes the status line of a card run that is %s", (value, line) => {
    const entries = [status("run-1", value, value === "failed" ? "quota_exhausted" : null)]

    const thread = reduceDevThread(entries, { ...NO_QUOTA, quotaResetsAt: new Date(AT_11_42) })

    expect(thread.items).toEqual([{ kind: "status", status: value, text: line }])
  })
})
