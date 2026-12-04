import type { RunStatus } from "@/generated/agent-os"
import type { AgentOsEvent } from "@/server/agent-os/events"
import { AT } from "@/testing/agent-os-fixtures"

import { isActiveRunStatus, runEventSchema, toRunEvent } from "./run-events"

const statusFailed = (): AgentOsEvent => ({
  kind: "status",
  status: "failed",
  failure_reason: "worker_lost",
  at: AT,
})
const text = (): AgentOsEvent => ({ kind: "text", text: "Bonjour", at: AT })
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
  at: AT,
})

describe("toRunEvent", () => {
  it("translates a status with a failure reason into the portfolio format", () => {
    const translated = toRunEvent(statusFailed())

    expect(translated).toEqual({
      type: "status",
      status: "failed",
      failureReason: "worker_lost",
      at: AT,
    })
  })

  it("keeps a null failure reason on a status", () => {
    const event: AgentOsEvent = { kind: "status", status: "running", failure_reason: null, at: AT }

    const translated = toRunEvent(event)

    expect(translated).toEqual({ type: "status", status: "running", failureReason: null, at: AT })
  })

  it("translates a text", () => {
    const translated = toRunEvent(text())

    expect(translated).toEqual({ type: "text", text: "Bonjour", at: AT })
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
      at: AT,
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
      at: AT,
    })
  })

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
  it("accepts the end marker", () => {
    const parsed = runEventSchema.safeParse({ type: "end" })

    expect(parsed.success).toBe(true)
  })

  it.each([
    ["status", statusFailed],
    ["text", text],
    ["question", question],
    ["approval", approval],
    ["answer", answer],
    ["decision", decision],
    ["tool", tool],
    ["entity", entity],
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
