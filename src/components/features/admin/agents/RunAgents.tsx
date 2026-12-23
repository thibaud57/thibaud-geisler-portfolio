import { Bot } from "lucide-react"

import { Trace } from "@/components/ui/trace"
import type { RunAgent } from "@/lib/dev/run-progress"

import { TraceEntry, type TraceStatus } from "./TraceEntry"

const AGENT_DISPLAYS = {
  running: { status: "running", stateLabel: "en cours" },
  done: { status: undefined, stateLabel: "fait" },
  error: { status: "error", stateLabel: "échec" },
  stopped: { status: "pending", stateLabel: "arrêté" },
} as const satisfies Record<RunAgent["state"], { status: TraceStatus; stateLabel: string }>

/** Sous-agents lancés par la session d'un run, leur durée une fois finis. */
export function RunAgents({ agents }: { agents: readonly RunAgent[] }) {
  return (
    <Trace>
      {agents.map((agent) => (
        <TraceEntry
          key={agent.id}
          icon={Bot}
          {...AGENT_DISPLAYS[agent.state]}
          title={agent.label}
          durationMs={agent.durationMs}
        />
      ))}
    </Trace>
  )
}
