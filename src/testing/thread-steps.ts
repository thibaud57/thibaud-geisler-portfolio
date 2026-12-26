import type { RunTask } from "@/lib/agent-jobs/run-progress"
import type { AgentStep, ToolStep } from "@/lib/agent-jobs/thread"
import type { StepTarget } from "@/lib/agent-os/run-events"

export const runTask = (label: string, state: RunTask["state"] = "pending"): RunTask => ({
  label,
  state,
  durationMs: null,
})

export const toolStep = (overrides: Partial<ToolStep> = {}): ToolStep => ({
  kind: "tool",
  callId: "call-1",
  toolName: "WebFetch",
  target: null,
  label: null,
  agentId: null,
  state: "done",
  durationMs: null,
  written: null,
  ...overrides,
})

export const agentStep = (overrides: Partial<AgentStep> = {}): AgentStep => ({
  kind: "agent",
  id: "agent-1",
  label: "Revue agent-1",
  state: "done",
  durationMs: null,
  steps: [],
  ...overrides,
})

/** Cible d'un appel sur une fiche, `<type>-1` par défaut ; `null` pour une liste ou une création. */
export const entityTarget = (entity: string, id: string | null = `${entity}-1`): StepTarget => ({
  kind: "entity",
  entity,
  id,
})

/** Appel qui vise une fiche, `<type>-1` par défaut. */
export const recordStep = (
  entity: string,
  { id, ...overrides }: Partial<ToolStep> & { id?: string | null } = {},
): ToolStep =>
  toolStep({
    toolName: "mcp__crm__crm_fetch",
    target: entityTarget(entity, id),
    ...overrides,
  })
