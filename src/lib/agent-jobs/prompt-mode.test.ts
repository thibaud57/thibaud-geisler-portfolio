import { describe, expect, it } from "vitest"

import type { RunStatus } from "@/generated/agent-os"

import { runPromptModeOf, type RunPromptMode } from "./prompt-mode"
import type { PendingInput } from "./thread"

const NONE: PendingInput = { kind: "none" }
const QUESTION: PendingInput = { kind: "question", question: "Quel secteur pour Acme ?" }
const QUESTIONNAIRE: PendingInput = { kind: "questionnaire" }
const APPROVAL: PendingInput = { kind: "approval", approvalId: "approval-1" }
const FOLLOW_UP: PendingInput = { kind: "follow-up" }

const HOLD: RunPromptMode = { kind: "hold" }
const ANSWER: RunPromptMode = { kind: "answer", question: "Quel secteur pour Acme ?" }
const CLOSED: RunPromptMode = { kind: "none" }

const runOf = (status: RunStatus | null, pending: PendingInput = NONE) => ({
  unreadable: null,
  status,
  thread: { pending },
  awaitingNewRun: false,
})

describe("runPromptModeOf", () => {
  it.each([
    { state: "a queued job", run: runOf("queued"), mode: HOLD },
    { state: "a running job", run: runOf("running"), mode: HOLD },
    {
      state: "a follow-up whose run has emitted nothing",
      run: { ...runOf("done", FOLLOW_UP), awaitingNewRun: true },
      mode: HOLD,
    },
    { state: "a questionnaire", run: runOf("waiting", QUESTIONNAIRE), mode: HOLD },
    { state: "a tool approval", run: runOf("waiting", APPROVAL), mode: HOLD },
    { state: "a waiting run not replayed yet", run: runOf("waiting"), mode: HOLD },
    { state: "a single question", run: runOf("waiting", QUESTION), mode: ANSWER },
    { state: "a finished job", run: runOf("done", FOLLOW_UP), mode: { kind: "follow-up" } },
    { state: "a finished job not replayed yet", run: runOf("done"), mode: CLOSED },
    { state: "a failed job", run: runOf("failed"), mode: CLOSED },
    { state: "an interrupted job", run: runOf("interrupted"), mode: CLOSED },
    { state: "a chain not read yet", run: runOf(null), mode: CLOSED },
    {
      state: "an unreadable chain",
      run: { ...runOf("running"), unreadable: "Ce run n'existe plus" },
      mode: CLOSED,
    },
  ])("gives the job prompt of $state", ({ run, mode }) => {
    const result = runPromptModeOf(run, { followUps: true })

    expect(result).toEqual(mode)
  })

  it.each([
    { state: "a queued run", run: runOf("queued"), mode: HOLD },
    { state: "a running run", run: runOf("running"), mode: HOLD },
    { state: "a questionnaire", run: runOf("waiting", QUESTIONNAIRE), mode: HOLD },
    { state: "a tool approval", run: runOf("waiting", APPROVAL), mode: HOLD },
    { state: "a single question", run: runOf("waiting", QUESTION), mode: ANSWER },
    { state: "a finished run", run: runOf("done", FOLLOW_UP), mode: CLOSED },
    { state: "a failed run", run: runOf("failed"), mode: CLOSED },
    { state: "an interrupted run", run: runOf("interrupted"), mode: CLOSED },
  ])("gives the dev run prompt of $state", ({ run, mode }) => {
    const result = runPromptModeOf(run, { followUps: false })

    expect(result).toEqual(mode)
  })

  it.each([
    { state: "a failed run", run: runOf("failed"), mode: { kind: "restart" } },
    { state: "an interrupted run", run: runOf("interrupted"), mode: { kind: "restart" } },
    { state: "a running run", run: runOf("running"), mode: HOLD },
    {
      state: "a failed run whose chain is unreadable",
      run: { ...runOf("failed"), unreadable: "Ce run n'existe plus" },
      mode: CLOSED,
    },
  ])("takes a message to restart where a surface allows it: $state", ({ run, mode }) => {
    const result = runPromptModeOf(run, { followUps: true, restarts: true })

    expect(result).toEqual(mode)
  })
})
