import type { RunStatus } from "@/generated/agent-os"
import { zTextEventOut } from "@/generated/agent-os/zod.gen"
import type { AgentOsEvent } from "@/server/agent-os/events"
import { ATTACHMENT_ID, AT, PDF_ATTACHMENT } from "@/testing/agent-os-fixtures"

import { isActiveRunStatus, runEventSchema, toRunEvent, type StepTarget } from "./run-events"

const statusFailed = (): AgentOsEvent => ({
  kind: "status",
  status: "failed",
  failure_reason: "worker_lost",
  at: AT,
})
const text = (): AgentOsEvent => ({
  kind: "text",
  text: "Bonjour",
  starts_message: true,
  at: AT,
})
const question = (): AgentOsEvent => ({
  kind: "question",
  questions: [
    {
      question: "Quelle société ?",
      header: "Société",
      options: [{ label: "Acme", description: "Paris" }],
      multi_select: false,
    },
  ],
  at: AT,
})
const approval = (): AgentOsEvent => ({
  kind: "approval",
  approval_id: "0123456789abcdef",
  tool_name: "Bash",
  arguments: '{"command":"ls"}',
  decision_reason: null,
  blocked_path: "/tmp/x",
  at: AT,
})
const answer = (): AgentOsEvent => ({
  kind: "answer",
  answers: {
    "Écrire la fiche d'Acme ?": { kind: "choice", labels: ["Accepter"] },
    "Quel secteur ?": { kind: "text", text: "fintech" },
  },
  attachments: [],
  at: AT,
})
const message = (): AgentOsEvent => ({
  kind: "message",
  text: "Reprends la fiche d'Acme.",
  attachments: [PDF_ATTACHMENT],
  at: AT,
})
const decision = (): AgentOsEvent => ({
  kind: "decision",
  approval_id: "0123456789abcdef",
  decision: "approve",
  at: AT,
})
const tool = (): AgentOsEvent => ({
  kind: "tool",
  tool_call_id: "call-1",
  name: "Read",
  phase: "started",
  is_error: null,
  target: null,
  label: null,
  agent_id: null,
  at: AT,
})
const entity = (): AgentOsEvent => ({
  kind: "entity",
  entity: "company",
  id: "c-1",
  action: "created",
  at: AT,
})
const finding = (): AgentOsEvent => ({
  kind: "finding",
  id: "f-1",
  severity: "low",
  category: "docs",
  title: "Typo",
  path: null,
  line: null,
  page: null,
  at: AT,
})

const todo = (): AgentOsEvent => ({
  kind: "todo",
  tasks: [
    { label: "Phase 1 : implémentation", status: "completed", started_at: AT, finished_at: AT },
    { label: "Task 1 : modèle", status: "pending", started_at: null, finished_at: null },
  ],
  at: AT,
})
const agent = (): AgentOsEvent => ({
  kind: "agent",
  agent_id: "call-2",
  label: "Revue de la tâche 1",
  phase: "finished",
  is_error: false,
  at: AT,
})
const image = (): AgentOsEvent => ({
  kind: "image",
  attachment_id: ATTACHMENT_ID,
  caption: "Écran de la veille",
  media_type: "image/png",
  at: AT,
})

describe("toRunEvent", () => {
  const statusRunning = (): AgentOsEvent => ({
    kind: "status",
    status: "running",
    failure_reason: null,
    at: AT,
  })

  it.each([
    {
      said: "translates a status with a failure reason into the portfolio format",
      sample: statusFailed,
      expected: { type: "status", status: "failed", failureReason: "worker_lost", at: AT },
    },
    {
      said: "keeps a null failure reason on a status",
      sample: statusRunning,
      expected: { type: "status", status: "running", failureReason: null, at: AT },
    },
  ])("$said", ({ sample, expected }) => {
    const translated = toRunEvent(sample())

    expect(translated).toEqual(expected)
  })

  it("translates a text", () => {
    const translated = toRunEvent(text())

    expect(translated).toEqual({ type: "text", text: "Bonjour", startsMessage: true, at: AT })
  })

  it("reads a text without message start as a continuation", () => {
    const event = zTextEventOut.parse({ kind: "text", text: "Bonjour", at: AT })

    const translated = toRunEvent(event)

    expect(translated).toMatchObject({ startsMessage: false })
  })

  it("translates a task list into the portfolio format", () => {
    const translated = toRunEvent(todo())

    expect(translated).toEqual({
      type: "todo",
      tasks: [
        { label: "Phase 1 : implémentation", status: "completed", startedAt: AT, finishedAt: AT },
        { label: "Task 1 : modèle", status: "pending", startedAt: null, finishedAt: null },
      ],
      at: AT,
    })
  })

  it("translates a sub-agent step", () => {
    const translated = toRunEvent(agent())

    expect(translated).toEqual({
      type: "agent",
      agentId: "call-2",
      label: "Revue de la tâche 1",
      phase: "finished",
      isError: false,
      at: AT,
    })
  })

  it("translates an image without its media type", () => {
    const translated = toRunEvent(image())

    expect(translated).toEqual({
      type: "image",
      attachmentId: ATTACHMENT_ID,
      caption: "Écran de la veille",
      at: AT,
    })
  })

  it("translates a question into the portfolio format", () => {
    const translated = toRunEvent(question())

    expect(translated).toEqual({
      type: "question",
      questions: [
        {
          question: "Quelle société ?",
          header: "Société",
          options: [{ label: "Acme", description: "Paris" }],
          multiSelect: false,
        },
      ],
      at: AT,
    })
  })

  it("translates an approval keeping its arguments as text", () => {
    const translated = toRunEvent(approval())

    expect(translated).toEqual({
      type: "approval",
      approvalId: "0123456789abcdef",
      toolName: "Bash",
      arguments: '{"command":"ls"}',
      decisionReason: null,
      blockedPath: "/tmp/x",
      at: AT,
    })
  })

  it("translates an answer keeping each answer keyed by its question", () => {
    const translated = toRunEvent(answer())

    expect(translated).toEqual({
      type: "answer",
      answers: {
        "Écrire la fiche d'Acme ?": { kind: "choice", labels: ["Accepter"] },
        "Quel secteur ?": { kind: "text", text: "fintech" },
      },
      attachments: [],
      at: AT,
    })
  })

  it("relays the attachments of an answer", () => {
    const event: AgentOsEvent = {
      kind: "answer",
      answers: { "Quel secteur ?": { kind: "text", text: "fintech" } },
      attachments: [
        { id: ATTACHMENT_ID, name: "capture.png", media_type: "image/png", size_bytes: 2048 },
      ],
      at: AT,
    }

    const translated = toRunEvent(event)

    expect(translated).toMatchObject({
      attachments: [{ id: ATTACHMENT_ID, name: "capture.png" }],
    })
  })

  it("translates a decision into the portfolio format", () => {
    const translated = toRunEvent(decision())

    expect(translated).toEqual({
      type: "decision",
      approvalId: "0123456789abcdef",
      decision: "approve",
      at: AT,
    })
  })

  it("translates a tool with a null error flag", () => {
    const translated = toRunEvent(tool())

    expect(translated).toEqual({
      type: "tool",
      callId: "call-1",
      name: "Read",
      phase: "started",
      isError: null,
      target: null,
      label: null,
      agentId: null,
      at: AT,
    })
  })

  it.each<[string, StepTarget | null, string | null, string | null]>([
    ["a record", { kind: "entity", entity: "company", id: "c-1" }, "Acme", null],
    ["a file", { kind: "path", path: "docs/fiche-acme.md" }, null, "call-2"],
    ["no target", null, null, null],
  ])(
    "relays the target, label and agent of a tool event on %s",
    (_case, target, label, agentId) => {
      const event: AgentOsEvent = {
        kind: "tool",
        tool_call_id: "call-1",
        name: "Read",
        phase: "started",
        is_error: null,
        target,
        label,
        agent_id: agentId,
        at: AT,
      }

      const translated = toRunEvent(event)

      expect(translated).toMatchObject({ target, label, agentId })
    },
  )

  it("translates an entity", () => {
    const translated = toRunEvent(entity())

    expect(translated).toEqual({
      type: "entity",
      entity: "company",
      id: "c-1",
      action: "created",
      at: AT,
    })
  })

  it("drops a finding", () => {
    const translated = toRunEvent(finding())

    expect(translated).toBeNull()
  })
})

describe("runEventSchema", () => {
  it.each([
    { said: "accepts the end marker", event: { type: "end" }, accepted: true },
    { said: "ignores an unknown event kind", event: { type: "thinking", at: AT }, accepted: false },
  ])("$said", ({ event, accepted }) => {
    const parsed = runEventSchema.safeParse(event)

    expect(parsed.success).toBe(accepted)
  })

  it.each([
    ["status", statusFailed],
    ["text", text],
    ["question", question],
    ["approval", approval],
    ["answer", answer],
    ["message", message],
    ["decision", decision],
    ["tool", tool],
    ["entity", entity],
    ["todo", todo],
    ["agent", agent],
    ["image", image],
  ])("accepts a translated %s", (_kind, createSample) => {
    const translated = toRunEvent(createSample())

    const parsed = runEventSchema.safeParse(translated)

    expect(parsed.success).toBe(true)
  })
})

describe("isActiveRunStatus", () => {
  it.each<[RunStatus, boolean]>([
    ["queued", true],
    ["running", true],
    ["waiting", true],
    ["done", false],
    ["failed", false],
    ["interrupted", false],
  ])("answers %s with %s", (status, expected) => {
    expect(isActiveRunStatus(status)).toBe(expected)
  })
})
