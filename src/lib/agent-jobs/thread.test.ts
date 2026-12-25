import type { EntityAction } from "@/generated/agent-os"
import { formatShortDateTime } from "@/lib/date-time"
import { DEV_CARD_STATUS_TEXTS } from "@/lib/dev/card-runs"
import {
  agent,
  answer,
  approval,
  attachmentRef,
  choice,
  decision,
  entry,
  image,
  message,
  question,
  status,
  task,
  text,
  THREAD_AT as AT,
  todo,
  tool,
  answerWhich,
  askWhich,
  WHICH,
} from "@/testing/thread-entries"
import { entityTarget } from "@/testing/thread-steps"

import { parseProposal, reduceThread } from "./thread"
import { stepsOf, toolStepsOf } from "./thread-steps"

const NO_QUOTA = { quotaResetsAt: null }

type ToolFields = NonNullable<Parameters<typeof tool>[5]>

const started = (callId: string, fields: ToolFields = {}) =>
  tool("run-1", callId, "started", AT, null, fields)

const finished = (callId: string, fields: ToolFields = {}) =>
  tool("run-1", callId, "finished", AT, false, fields)

const wrote = (id: string, action: EntityAction = "updated") =>
  entry("run-1", { type: "entity", entity: "company", id, action, at: AT })

const proposalKey = (title: string) => `${title}\n- Entreprise Acme : secteur`

const waitingProposal = (runId: string, title: string) =>
  question(runId, choice("Proposition", ["Accepter", "Refuser"], proposalKey(title)))

const proposalOutcomes = (thread: ReturnType<typeof reduceThread>) =>
  thread.items.flatMap((item) => (item.kind === "proposal" ? [item.outcome] : []))

const approvalOutcomes = (thread: ReturnType<typeof reduceThread>) =>
  thread.items.flatMap((item) => (item.kind === "approval" ? [item.outcome] : []))

const PROPOSAL_TEXT = "Écrire la fiche d'Acme ?\n- Entreprise Acme : secteur, taille"

describe("reduceThread", () => {
  it("turns a two-option Proposition question into a proposal card", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", choice("Proposition", ["Accepter", "Refuser"], PROPOSAL_TEXT)),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toContainEqual({
      kind: "proposal",
      question: PROPOSAL_TEXT,
      title: "Écrire la fiche d'Acme ?",
      lines: ["Entreprise Acme : secteur, taille"],
      outcome: null,
    })
    expect(thread.pending).toEqual({ kind: "question", question: PROPOSAL_TEXT })
  })

  it.each([
    [
      "groups a finished tool call into a done step labelled and timed",
      [
        tool("run-1", "call-1", "started", "2026-11-30T10:00:00.000Z"),
        tool("run-1", "call-1", "finished", "2026-11-30T10:00:02.000Z", false),
      ],
      "done",
      2000,
    ],
    [
      "keeps a started tool call running without duration",
      [tool("run-1", "call-1", "started", AT)],
      "running",
      null,
    ],
    [
      "marks a tool call finished with an error as an error step",
      [
        tool("run-1", "call-1", "started", "2026-11-30T10:00:00.000Z"),
        tool("run-1", "call-1", "finished", "2026-11-30T10:00:01.000Z", true),
      ],
      "error",
      1000,
    ],
  ])("%s", (_label, entries, state, durationMs) => {
    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      {
        kind: "steps",
        steps: [
          {
            kind: "tool",
            callId: "call-1",
            toolName: "mcp__crm__crm_search",
            target: null,
            label: null,
            agentId: null,
            state,
            durationMs,
            written: null,
          },
        ],
      },
    ])
  })

  it("groups consecutive tool calls into one steps item", () => {
    const entries = [
      tool("run-1", "call-1", "started", AT),
      tool("run-1", "call-2", "started", AT),
      tool("run-1", "call-1", "finished", AT, false),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toHaveLength(1)
    expect(thread.items[0]).toMatchObject({
      kind: "steps",
      steps: [
        { callId: "call-1", state: "done" },
        { callId: "call-2", state: "running" },
      ],
    })
  })

  it("keeps the target and label of a step", () => {
    const fields = {
      name: "Read",
      target: { kind: "path", path: "docs/acme.md" },
      label: "Fiche d'Acme",
      agentId: "agent-9",
    } as const

    const thread = reduceThread([started("call-1", fields)], NO_QUOTA)

    expect(stepsOf(thread.items)).toMatchObject([
      { target: fields.target, label: fields.label, agentId: fields.agentId },
    ])
  })

  it.each([
    [
      "takes the target of the finished event",
      { target: entityTarget("company", "company-1"), label: "Acme" },
      { target: entityTarget("company", "company-1"), label: "Acme" },
    ],
    [
      "keeps the target and label of the start when the finished event has none",
      { target: null, label: null },
      { target: entityTarget("company", null), label: "Création" },
    ],
  ])("%s", (_name, end, expected) => {
    const entries = [
      started("call-1", { target: entityTarget("company", null), label: "Création" }),
      finished("call-1", end),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(stepsOf(thread.items)).toMatchObject([{ ...expected, state: "done" }])
  })

  it("finishes a step whose start was missed", () => {
    const entries = [finished("call-1", { target: entityTarget("company", "company-1") })]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(stepsOf(thread.items)).toMatchObject([
      {
        callId: "call-1",
        state: "done",
        durationMs: null,
        target: entityTarget("company", "company-1"),
      },
    ])
  })

  it("nests the steps of a sub-agent under its agent step", () => {
    const entries = [
      agent("run-1", "agent-1", "started", "2026-11-30T10:00:00.000Z"),
      text("run-1", "Je continue.", true),
      started("call-1", { agentId: "agent-1" }),
      finished("call-1", { agentId: "agent-1" }),
      agent("run-1", "agent-1", "finished", "2026-11-30T10:00:05.000Z", false),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["steps", "text"])
    expect(stepsOf(thread.items)).toMatchObject([
      {
        kind: "agent",
        id: "agent-1",
        label: "Revue agent-1",
        state: "done",
        durationMs: 5000,
        steps: [{ callId: "call-1", state: "done" }],
      },
    ])
  })

  it("drops a block left without any step", () => {
    const hidden = { name: "ToolSearch" }
    const entries = [
      started("call-1", hidden),
      finished("call-1", hidden),
      text("run-1", "Voilà", true),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([{ kind: "text", markdown: "Voilà" }])
  })

  it("removes the hidden calls of a sub-agent and keeps its line", () => {
    const hidden = { name: "ToolSearch", agentId: "agent-1" }
    const entries = [
      agent("run-1", "agent-1", "started"),
      started("call-1", hidden),
      finished("call-1", hidden),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(stepsOf(thread.items)).toMatchObject([{ kind: "agent", id: "agent-1", steps: [] }])
  })

  it("adopts a step received before its agent", () => {
    const entries = [
      started("call-1", { agentId: "agent-1" }),
      text("run-1", "Je continue.", true),
      started("call-2"),
      started("call-3", { agentId: "agent-1" }),
      agent("run-1", "agent-1", "started"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    // Le bloc du premier appel, vidé par son déplacement, disparaît
    expect(thread.items.map((item) => item.kind)).toEqual(["text", "steps"])
    expect(stepsOf(thread.items)).toMatchObject([
      { callId: "call-2" },
      { kind: "agent", id: "agent-1", steps: [{ callId: "call-1" }, { callId: "call-3" }] },
    ])
  })

  it("keeps a step whose agent is never announced in its block", () => {
    const entries = [
      agent("run-1", "agent-1", "started"),
      started("call-1", { agentId: "agent-nested" }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(stepsOf(thread.items)).toMatchObject([
      { kind: "agent", steps: [] },
      { kind: "tool", callId: "call-1" },
    ])
  })

  it.each([
    "mcp__crm__crm_create",
    "mcp__crm__crm_update",
    "mcp__crm__crm_delete",
    "mcp__crm__crm_upload",
    "mcp__crm__crm_fetch_company_logo",
  ])("attaches an entity to the write step of the same target: %s", (name) => {
    const fields = { name, target: entityTarget("company", "company-1") }
    const entries = [started("call-1", fields), finished("call-1", fields), wrote("company-1")]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["steps"])
    expect(toolStepsOf(thread.items)).toMatchObject([{ written: "updated" }])
  })

  it("attaches each entity to the last write step that has none", () => {
    const write = { name: "mcp__crm__crm_update", target: entityTarget("company", "company-1") }
    const read = { name: "mcp__crm__crm_fetch", target: entityTarget("company", "company-1") }
    const entries = [
      finished("call-1", write),
      finished("call-2", write),
      finished("call-3", read),
      wrote("company-1", "updated"),
      wrote("company-1", "created"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(toolStepsOf(thread.items).map((step) => step.written)).toEqual([
      "created",
      "updated",
      null,
    ])
  })

  it.each([
    [
      "still runs",
      [
        started("call-2", {
          name: "mcp__crm__crm_update",
          target: entityTarget("company", "company-1"),
        }),
      ],
    ],
    [
      "failed",
      [
        tool("run-1", "call-2", "finished", AT, true, {
          name: "mcp__crm__crm_update",
          target: entityTarget("company", "company-1"),
        }),
      ],
    ],
  ])("attaches an entity to the finished write, not to a later one that %s", (_label, later) => {
    const write = { name: "mcp__crm__crm_update", target: entityTarget("company", "company-1") }
    const entries = [
      started("call-1", write),
      ...later,
      finished("call-1", write),
      wrote("company-1"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(toolStepsOf(thread.items).map((step) => step.written)).toEqual(["updated", null])
  })

  it("attaches an entity to a write step of a sub-agent", () => {
    const fields = {
      name: "mcp__crm__crm_update",
      target: entityTarget("company", "company-1"),
      agentId: "agent-1",
    }
    const entries = [
      agent("run-1", "agent-1", "started"),
      finished("call-1", fields),
      wrote("company-1"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["steps"])
    expect(toolStepsOf(thread.items)).toMatchObject([{ written: "updated" }])
  })

  it.each([
    ["reads the record", "mcp__crm__crm_fetch", entityTarget("company", "company-1")],
    ["writes another record", "mcp__crm__crm_update", entityTarget("company", "company-2")],
    ["names no record", "mcp__crm__crm_update", null],
  ])("keeps the entity line without a matching step: the step %s", (_label, name, target) => {
    const entries = [finished("call-1", { name, target }), wrote("company-1")]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["steps", "entity"])
    expect(toolStepsOf(thread.items)).toMatchObject([{ written: null }])
  })

  it.each([
    ["fails", [status("run-1", "failed", "worker_lost")], "stopped"],
    ["is stopped", [status("run-1", "interrupted")], "stopped"],
    ["is relaunched", [status("run-1", "failed"), status("run-1", "queued")], "stopped"],
    ["ends", [status("run-1", "done")], "done"],
  ])("closes the running steps and agents with their run when it %s", (_label, later, state) => {
    const entries = [
      status("run-1", "running"),
      agent("run-1", "agent-1", "started"),
      started("call-1", { agentId: "agent-1" }),
      started("call-2"),
      tool("run-1", "call-3", "finished", AT, true),
      ...later,
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(stepsOf(thread.items).map((step) => step.state)).toEqual([state, state, "error"])
    expect(toolStepsOf(thread.items).map((step) => step.state)).toEqual([state, state, "error"])
  })

  it.each([
    ["done", "done"],
    ["failed", "stopped"],
    ["interrupted", "stopped"],
  ] as const)("closes a step and an agent started after the run is %s", (final, state) => {
    const entries = [
      status("run-1", final),
      agent("run-1", "agent-1", "started"),
      started("call-1", { agentId: "agent-1" }),
      started("call-2"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(stepsOf(thread.items).map((step) => step.state)).toEqual([state, state])
    expect(toolStepsOf(thread.items).map((step) => step.state)).toEqual([state, state])
  })

  it("stops a step received between a failure and its relaunch", () => {
    const entries = [status("run-1", "failed"), started("call-1"), status("run-1", "queued")]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(toolStepsOf(thread.items).map((step) => step.state)).toEqual(["stopped"])
  })

  it("keeps the texts and steps of a run queued again after an answer", () => {
    const beforeResume = [
      status("run-1", "running"),
      text("run-1", "Je lis la page.", true),
      agent("run-1", "agent-1", "started"),
      tool("run-1", "call-1", "started", "2026-11-30T10:00:00.000Z"),
      approval("run-1", "approval-1"),
      status("run-1", "waiting"),
      decision("run-1", "approval-1", "approve"),
      status("run-1", "queued"),
    ]
    const resumed = [
      status("run-1", "running"),
      tool("run-1", "call-1", "finished", "2026-11-30T10:00:02.000Z", false),
    ]

    const queued = reduceThread(beforeResume, NO_QUOTA)
    const finishedLater = reduceThread([...beforeResume, ...resumed], NO_QUOTA)

    expect(queued.items.map((item) => item.kind)).toEqual(["text", "steps", "approval", "status"])
    expect(stepsOf(queued.items).map((step) => step.state)).toEqual(["running", "running"])
    expect(stepsOf(finishedLater.items).at(-1)).toMatchObject({ state: "done", durationMs: 2000 })
  })

  it.each([
    [
      "streamed blocks of one message",
      [text("run-1", "Je vérifie", true), text("run-1", " la date"), text("run-1", " du site.")],
      ["Je vérifie la date du site."],
    ],
    [
      "a text after a step",
      [text("run-1", "Avant"), tool("run-1", "call-1", "started", AT), text("run-1", "Après")],
      ["Avant", "Après"],
    ],
    [
      "a text after an image",
      [text("run-1", "Avant"), image("run-1", "image-1"), text("run-1", "Après")],
      ["Avant", "Après"],
    ],
    [
      "a block that follows a task list",
      [
        text("run-1", "Je lance", true),
        todo("run-1", task("Task 1")),
        text("run-1", " les tests."),
      ],
      ["Je lance les tests."],
    ],
    [
      "two messages with a task list between them",
      [
        text("run-1", "Je vérifie.", true),
        todo("run-1", task("Vérifier la date")),
        text("run-1", "La date suit.", true),
      ],
      ["Je vérifie.", "La date suit."],
    ],
  ])("opens a text on startsMessage or after another item: %s", (_label, entries, expected) => {
    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.flatMap((item) => (item.kind === "text" ? [item.markdown] : []))).toEqual(
      expected,
    )
  })

  it("turns a message into an owner turn with its attachments", () => {
    const entries = [message("run-1", "Ajoute le secteur", [attachmentRef("acme.pdf")])]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      {
        kind: "owner",
        runId: "run-1",
        text: "Ajoute le secteur",
        attachments: [{ id: "attachment-acme.pdf", name: "acme.pdf" }],
      },
    ])
  })

  it("turns each typed answer into an owner turn", () => {
    const entries = [
      answer("run-1", {
        "Quelle société ?": { kind: "text", text: "Garde Acme" },
        "Quel secteur ?": { kind: "text", text: "La fintech" },
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      { kind: "owner", runId: "run-1", text: "Garde Acme", attachments: [] },
      { kind: "owner", runId: "run-1", text: "La fintech", attachments: [] },
    ])
  })

  it("puts the attachments of an answer under its first owner turn", () => {
    const entries = [
      answer(
        "run-1",
        {
          "Quelle société ?": { kind: "choice", labels: ["Acme"] },
          "Quel secteur ?": { kind: "text", text: "La fintech" },
          "Quelle taille ?": { kind: "text", text: "Dix personnes" },
        },
        [attachmentRef("acme.pdf")],
      ),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toMatchObject([
      { text: "La fintech", attachments: [{ name: "acme.pdf" }] },
      { text: "Dix personnes", attachments: [] },
    ])
  })

  it("adds no owner turn for a choice answer", () => {
    const entries = [answer("run-1", { "Quelle société ?": { kind: "choice", labels: ["Acme"] } })]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([])
  })

  it.each([
    ["queued", [status("run-2", "queued")], ["text", "owner", "status"]],
    ["running", [status("run-2", "queued"), status("run-2", "running")], ["text", "owner"]],
  ])(
    "drops the follow-up separator when the next run opens with a message: %s",
    (_label, later, kinds) => {
      const entries = [
        text("run-1", "Premier"),
        status("run-1", "done"),
        message("run-2", "Ajoute le secteur"),
        ...later,
      ]

      const thread = reduceThread(entries, NO_QUOTA)

      expect(thread.items.map((item) => item.kind)).toEqual(kinds)
    },
  )

  it("keeps it for a run without message", () => {
    const entries = [text("run-1", "Premier"), status("run-1", "done"), text("run-2", "Second")]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toEqual(["text", "follow-up", "text"])
  })

  it.each([
    ["in the same session", []],
    ["in a new session", [todo("run-1")]],
  ])("replaces the status line behind the owner turn of a relaunch %s", (_label, between) => {
    const entries = [
      status("run-1", "failed", "worker_lost"),
      message("run-1", "Reprends"),
      ...between,
      status("run-1", "queued"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toMatchObject([{ kind: "owner" }, { kind: "status", status: "queued" }])
  })

  it("reads the status lines from statusTexts", () => {
    const statusTexts = {
      queued: "En file chez Acme",
      failed: (failedText: string) => failedText,
      interrupted: "Arrêté chez Acme",
    }

    const thread = reduceThread([status("run-1", "queued")], { ...NO_QUOTA, statusTexts })

    expect(thread.items).toEqual([{ kind: "status", status: "queued", text: "En file chez Acme" }])
  })

  it("reads the tasks and images of any thread", () => {
    const entries = [
      todo("run-1", task("Vérifier la date", "in_progress")),
      agent("run-1", "agent-1", "started"),
      image("run-1", "image-1"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.tasks).toMatchObject([{ label: "Vérifier la date" }])
    expect(thread.items).toMatchObject([
      { kind: "steps", steps: [{ kind: "agent", id: "agent-1" }] },
      { kind: "image", attachmentId: "image-1" },
    ])
  })

  it("clears the tasks on an empty todo", () => {
    const entries = [todo("run-1", task("Vérifier la date")), todo("run-1")]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.tasks).toEqual([])
  })

  it.each([
    ["at its first message", [message("run-2", "Ajoute le secteur")], []],
    ["at its first status", [status("run-2", "queued")], []],
    [
      "until the todo of that run",
      [message("run-2", "Ajoute le secteur"), todo("run-2", task("Task 2"))],
      ["Task 2"],
    ],
  ])("clears the tasks when the next run of a chain starts: %s", (_label, later, labels) => {
    const entries = [todo("run-1", task("Task 1", "completed")), status("run-1", "done"), ...later]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.tasks.map((item) => item.label)).toEqual(labels)
  })

  it("replaces the whole task list at each event", () => {
    const at = "2026-11-30T10:00:00.000Z"
    const later = "2026-11-30T10:14:00.000Z"
    const entries = [
      todo("run-1", task("Task 1", "in_progress", at), task("Task 2")),
      todo("run-1", task("Task 1", "completed", at, later), task("Task 3")),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.tasks).toEqual([
      { label: "Task 1", state: "done", durationMs: 14 * 60_000 },
      { label: "Task 3", state: "pending", durationMs: null },
    ])
  })

  it.each([
    ["marks it failed when the run fails", [status("run-1", "failed")], "error"],
    ["marks it stopped when the run is stopped", [status("run-1", "interrupted")], "stopped"],
    [
      "puts it back to do while a retried run waits in the queue",
      [status("run-1", "failed"), status("run-1", "queued")],
      "pending",
    ],
    [
      "shows it at work again once the retry starts",
      [status("run-1", "failed"), status("run-1", "queued"), status("run-1", "running")],
      "running",
    ],
  ])("closes or reopens the task at work: %s", (_label, later, state) => {
    const entries = [
      status("run-1", "running"),
      todo("run-1", task("Task 1", "in_progress"), task("Task 2")),
      ...later,
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.tasks.map((item) => item.state)).toEqual([state, "pending"])
  })

  it.each([
    ["shown before the question", [image("run-1", "image-1"), askWhich], ["image-1"]],
    ["of an answered question", [image("run-1", "image-1"), askWhich, answerWhich], []],
    [
      "of a question asked after an approval",
      [
        image("run-1", "image-1"),
        approval("run-1", "approval-1"),
        decision("run-1", "approval-1", "approve"),
        askWhich,
      ],
      ["image-1"],
    ],
  ])("keeps an image until its question is answered: %s", (_label, entries, expected) => {
    const thread = reduceThread(entries, NO_QUOTA)

    expect(
      thread.items.flatMap((item) => (item.kind === "image" ? [item.attachmentId] : [])),
    ).toEqual(expected)
  })

  it.each([
    ["a question", [askWhich, answerWhich]],
    ["an approval", [approval("run-1", "approval-1"), decision("run-1", "approval-1", "deny")]],
  ])("closes a prompt answered here or elsewhere: %s", (_label, exchange) => {
    const entries = [status("run-1", "waiting"), ...exchange]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "none" })
  })

  it("keeps a second question with the same text pending", () => {
    const entries = [
      status("run-1", "waiting"),
      askWhich,
      answerWhich,
      status("run-1", "running"),
      askWhich,
      status("run-1", "waiting"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "question", question: WHICH })
  })

  it.each([
    ["queued", "En file : il démarre dès qu'une place se libère sur le worker dev"],
    [
      "failed",
      `Échec · quota atteint, reprise possible le ${formatShortDateTime(new Date(AT))} · relancez ou abandonnez depuis la carte`,
    ],
    ["interrupted", "Arrêté depuis l'admin · relancez ou abandonnez depuis la carte"],
  ] as const)("writes the status line of a card run that is %s", (value, line) => {
    const entries = [status("run-1", value, value === "failed" ? "quota_exhausted" : null)]

    const thread = reduceThread(entries, {
      quotaResetsAt: new Date(AT),
      statusTexts: DEV_CARD_STATUS_TEXTS,
    })

    expect(thread.items).toEqual([{ kind: "status", status: value, text: line }])
  })

  it("keeps a proposal card when the options come as Refuser then Accepter", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", choice("Proposition", ["Refuser", "Accepter"], PROPOSAL_TEXT)),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items.map((item) => item.kind)).toContain("proposal")
  })

  it("keeps a proposal card with a title only when no line starts with a dash", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", choice("Proposition", ["Accepter", "Refuser"], "Écrire la fiche d'Acme ?")),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toContainEqual({
      kind: "proposal",
      question: "Écrire la fiche d'Acme ?",
      title: "Écrire la fiche d'Acme ?",
      lines: [],
      outcome: null,
    })
  })

  it("turns a Proposition header with three options into a questionnaire", () => {
    const questions = [choice("Proposition", ["Accepter", "Refuser", "Plus tard"])]

    const thread = reduceThread(
      [status("run-1", "waiting"), question("run-1", ...questions)],
      NO_QUOTA,
    )

    expect(thread.items).toContainEqual({ kind: "questionnaire", questions, answers: null })
    expect(thread.pending).toEqual({ kind: "question", question: questions[0]?.question })
  })

  it("turns two questions of one event into a questionnaire", () => {
    const questions = [
      choice("Société", ["Acme Paris", "Acme Lyon"], "Laquelle ?"),
      choice("Motivation", ["Haute", "Basse"], "Comment te sens-tu ?"),
    ]

    const thread = reduceThread(
      [status("run-1", "waiting"), question("run-1", ...questions)],
      NO_QUOTA,
    )

    expect(thread.items).toContainEqual({ kind: "questionnaire", questions, answers: null })
    expect(thread.pending).toEqual({ kind: "questionnaire" })
  })

  it("shows an approval card with the telegram marker and an approval pending under waiting", () => {
    const entries = [
      status("run-1", "waiting"),
      entry("run-1", {
        type: "approval",
        approvalId: "approval-1",
        toolName: "WebFetch",
        arguments: "https://example.com/team",
        decisionReason: "Domaine hors liste",
        blockedPath: null,
        at: AT,
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      {
        kind: "approval",
        approvalId: "approval-1",
        toolName: "WebFetch",
        arguments: "https://example.com/team",
        reason: "Domaine hors liste",
        outcome: null,
      },
      { kind: "telegram" },
    ])
    expect(thread.pending).toEqual({ kind: "approval", approvalId: "approval-1" })
  })

  it("closes the prompt on an approval when waiting comes without a question", () => {
    const entries = [
      status("run-1", "waiting"),
      entry("run-1", {
        type: "approval",
        approvalId: "approval-2",
        toolName: "WebFetch",
        arguments: "https://example.com",
        decisionReason: null,
        blockedPath: null,
        at: AT,
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.pending.kind).toBe("approval")
  })

  it("marks a proposal replaced when a typed answer precedes a new proposal", () => {
    const entries = [
      waitingProposal("run-1", "Écrire la fiche d'Acme ?"),
      answer("run-1", {
        [proposalKey("Écrire la fiche d'Acme ?")]: {
          kind: "text",
          text: "le secteur est la fintech",
        },
      }),
      waitingProposal("run-1", "Écrire la fiche d'Acme ? (fintech)"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(proposalOutcomes(thread)).toEqual(["Remplacée", null])
  })

  it("marks a proposal answered by a text as replaced, then the owner turn", () => {
    const entries = [
      status("run-1", "waiting"),
      waitingProposal("run-1", "Écrire la fiche d'Acme ?"),
      answer("run-1", {
        [proposalKey("Écrire la fiche d'Acme ?")]: { kind: "text", text: "plus tard" },
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toMatchObject([
      { kind: "proposal", outcome: "Remplacée" },
      { kind: "owner", text: "plus tard" },
    ])
    expect(thread.pending).toEqual({ kind: "none" })
  })

  it.each([
    ["Accepter", "Acceptée"],
    ["Refuser", "Refusée"],
  ] as const)("turns the chosen label %s into the outcome %s", (label, outcome) => {
    const entries = [
      status("run-1", "waiting"),
      waitingProposal("run-1", "Écrire la fiche d'Acme ?"),
      answer("run-1", {
        [proposalKey("Écrire la fiche d'Acme ?")]: { kind: "choice", labels: [label] },
      }),
      status("run-1", "running"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(proposalOutcomes(thread)).toEqual([outcome])
  })

  it("decides only the proposal the answer is keyed to", () => {
    const entries = [
      waitingProposal("run-1", "Première fiche ?"),
      answer("run-1", {
        [proposalKey("Première fiche ?")]: { kind: "choice", labels: ["Refuser"] },
      }),
      waitingProposal("run-1", "Seconde fiche ?"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(proposalOutcomes(thread)).toEqual(["Refusée", null])
  })

  it("closes the pending question once it is answered, before the run moves on", () => {
    const entries = [
      status("run-1", "waiting"),
      waitingProposal("run-1", "Écrire la fiche d'Acme ?"),
      answer("run-1", {
        [proposalKey("Écrire la fiche d'Acme ?")]: { kind: "choice", labels: ["Accepter"] },
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "none" })
    expect(thread.items).not.toContainEqual({ kind: "telegram" })
  })

  it("gives an answered question its choices", () => {
    const questions = [
      choice("Société", ["Acme", "Globex"], "Quelle société ?"),
      { ...choice("Sections", ["Workflows", "Agents"], "Quelles sections ?"), multiSelect: true },
    ]
    const entries = [
      status("run-1", "waiting"),
      question("run-1", ...questions),
      answer("run-1", {
        "Quelle société ?": { kind: "choice", labels: ["Acme"] },
        "Quelles sections ?": { kind: "choice", labels: ["Workflows", "Agents"] },
      }),
      status("run-1", "running"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      {
        kind: "questionnaire",
        questions,
        answers: { "Quelle société ?": "Acme", "Quelles sections ?": "Workflows, Agents" },
      },
    ])
    expect(thread.pending).toEqual({ kind: "none" })
  })

  it.each<{
    given: string
    society: Parameters<typeof answer>[1][string]
    answers: Record<string, string> | null
    typed: readonly string[]
  }>([
    {
      given: "beside a choice",
      society: { kind: "choice", labels: ["Acme"] },
      answers: { "Quelle société ?": "Acme" },
      typed: ["La fintech"],
    },
    {
      given: "for every question",
      society: { kind: "text", text: "Garde Acme" },
      answers: null,
      typed: ["Garde Acme", "La fintech"],
    },
  ])("leaves a typed answer to the owner turn: $given", ({ society, answers, typed }) => {
    const questions = [
      choice("Société", ["Acme", "Globex"], "Quelle société ?"),
      choice("Secteur", ["Banque", "Santé"], "Quel secteur ?"),
    ]
    const entries = [
      question("run-1", ...questions),
      answer("run-1", {
        "Quelle société ?": society,
        "Quel secteur ?": { kind: "text", text: "La fintech" },
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      { kind: "questionnaire", questions, answers },
      ...typed.map((value) => ({ kind: "owner", runId: "run-1", text: value, attachments: [] })),
    ])
  })

  it.each([
    ["approve", "Autorisé"],
    ["deny", "Refusé"],
  ] as const)("turns a %s decision into the approval outcome %s", (value, outcome) => {
    const entries = [
      status("run-1", "waiting"),
      approval("run-1", "approval-1"),
      decision("run-1", "approval-1", value),
      status("run-1", "running"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(approvalOutcomes(thread)).toEqual([outcome])
  })

  it("attaches a decision to the approval of the same approvalId only", () => {
    const entries = [
      approval("run-1", "approval-1"),
      approval("run-1", "approval-2"),
      decision("run-1", "approval-1", "deny"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(approvalOutcomes(thread)).toEqual(["Refusé", null])
  })

  it("ignores a decision whose approvalId matches no approval", () => {
    const entries = [
      status("run-1", "waiting"),
      approval("run-1", "approval-1"),
      decision("run-1", "approval-unknown", "approve"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(approvalOutcomes(thread)).toEqual([null])
    expect(thread.pending).toEqual({ kind: "approval", approvalId: "approval-1" })
  })

  it("lists a created entity", () => {
    const entries = [
      entry("run-1", {
        type: "entity",
        entity: "company",
        id: "company-1",
        action: "updated",
        at: AT,
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      { kind: "entity", entity: "company", id: "company-1", action: "updated" },
    ])
  })

  it("lists a deleted entity", () => {
    const entries = [
      entry("run-1", {
        type: "entity",
        entity: "workstream-task",
        id: "task-1",
        action: "deleted",
        at: AT,
      }),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([
      { kind: "entity", entity: "workstream-task", id: "task-1", action: "deleted" },
    ])
  })

  it("ends the thread without adding content on the end event", () => {
    const entries = [text("run-1", "Fini"), entry("run-1", { type: "end" })]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.items).toEqual([{ kind: "text", markdown: "Fini" }])
  })

  it("adds a queued status line that the running status removes", () => {
    const queued = reduceThread([status("run-1", "queued")], NO_QUOTA)
    const running = reduceThread([status("run-1", "queued"), status("run-1", "running")], NO_QUOTA)

    expect(queued.items).toEqual([
      {
        kind: "status",
        status: "queued",
        text: "En file : il démarre dès qu'une session se libère",
      },
    ])
    expect(running.items).toEqual([])
    expect(running.status).toBe("running")
  })

  it("writes the quota reset date in the failed status line", () => {
    const resetsAt = new Date("2026-11-30T13:30:00.000Z")

    const thread = reduceThread([status("run-1", "failed", "quota_exhausted")], {
      quotaResetsAt: resetsAt,
    })

    expect(thread.items).toEqual([
      {
        kind: "status",
        status: "failed",
        text: `Échec · quota atteint, reprise possible le ${formatShortDateTime(resetsAt)} · son bouton en lance un nouveau`,
      },
    ])
  })

  it("adds an interrupted status line", () => {
    const thread = reduceThread([status("run-1", "interrupted")], NO_QUOTA)

    expect(thread.items).toEqual([
      {
        kind: "status",
        status: "interrupted",
        text: "Arrêté depuis l'admin · son bouton en lance un nouveau",
      },
    ])
  })

  it("offers a follow-up when the run is done", () => {
    const thread = reduceThread(
      [text("run-1", "Fiche complétée"), status("run-1", "done")],
      NO_QUOTA,
    )

    expect(thread.pending).toEqual({ kind: "follow-up" })
    expect(thread.status).toBe("done")
  })

  it("has no pending input while the run is running", () => {
    const entries = [
      status("run-1", "waiting"),
      question("run-1", choice("Proposition", ["Accepter", "Refuser"], PROPOSAL_TEXT)),
      status("run-1", "running"),
    ]

    const thread = reduceThread(entries, NO_QUOTA)

    expect(thread.pending).toEqual({ kind: "none" })
    expect(thread.items.some((item) => item.kind === "telegram")).toBe(false)
  })

  it("starts from a null status and no pending input on an empty thread", () => {
    const thread = reduceThread([], NO_QUOTA)

    expect(thread).toEqual({
      items: [],
      status: null,
      pending: { kind: "none" },
      tasks: [],
    })
  })
})

describe("parseProposal", () => {
  it("splits the title and the write lines of a proposal", () => {
    const proposal = choice(
      "Proposition",
      ["Accepter", "Refuser"],
      "Titre ?\n- Ligne un\n- Ligne deux",
    )

    expect(parseProposal(proposal)).toEqual({ title: "Titre ?", lines: ["Ligne un", "Ligne deux"] })
  })

  it("returns null for another header", () => {
    const other = choice("Société", ["Accepter", "Refuser"])

    expect(parseProposal(other)).toBeNull()
  })
})
