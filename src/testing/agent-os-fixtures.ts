import type { RunOut } from "@/generated/agent-os/types.gen"

import type { FakeEvent } from "./agent-os"

export const RUN_ID = "0b8e2f6e-5d1c-4f43-9a3e-6d1f7a2c9b10"
export const AT = "2026-11-29T10:00:00Z"

export const runOut = (overrides: Partial<RunOut> = {}): RunOut => ({
  id: RUN_ID,
  status: "running",
  failure_reason: null,
  pr_url: null,
  worker: "assistant",
  card_id: null,
  parent_run_id: null,
  request: { type: "enrich_company", company_id: "c-1" },
  question: null,
  approval: null,
  abandoned_at: null,
  quota_resets_at: null,
  model: null,
  cost: "0",
  quota_delta: null,
  summary: null,
  entities: [],
  produced_specs: null,
  created_at: AT,
  updated_at: AT,
  ...overrides,
})

export const toolEvent = (id: string, phase: "started" | "finished"): FakeEvent => ({
  id,
  kind: "tool",
  data: {
    kind: "tool",
    tool_call_id: "call-1",
    name: "crm_fetch",
    phase,
    is_error: phase === "started" ? null : false,
    at: AT,
  },
})

export const statusEvent = (id: string, status: "running" | "done"): FakeEvent => ({
  id,
  kind: "status",
  data: { kind: "status", status, failure_reason: null, at: AT },
})

export const textEvent = (id: string, text: string): FakeEvent => ({
  id,
  kind: "text",
  data: { kind: "text", text, at: AT },
})

export const runningEvent = (): FakeEvent => statusEvent("1", "running")
export const doneEvent = (): FakeEvent => statusEvent("5", "done")

export const fiveEvents = (): readonly FakeEvent[] => [
  runningEvent(),
  toolEvent("2", "started"),
  textEvent("3", "Looking up Acme."),
  toolEvent("4", "finished"),
  doneEvent(),
]
