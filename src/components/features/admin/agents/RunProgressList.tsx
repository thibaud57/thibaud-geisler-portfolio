import { CircleCheck, CircleDot, CircleX, Loader, OctagonX } from "lucide-react"

import { Trace } from "@/components/ui/trace"
import { nestTasks, type RunTask } from "@/lib/dev/run-progress"
import type { IconComponent } from "@/lib/icons"

import { TraceEntry, type TraceStatus, type TraceTone } from "./TraceEntry"

export const TASK_DISPLAYS = {
  pending: { icon: CircleDot, status: "pending", stateLabel: "à faire" },
  running: { icon: Loader, status: "running", stateLabel: "en cours" },
  done: { icon: CircleCheck, status: undefined, stateLabel: "fait" },
  error: { icon: CircleX, tone: "destructive", status: "error", stateLabel: "échec" },
  stopped: { icon: OctagonX, status: "pending", stateLabel: "arrêté" },
} as const satisfies Record<
  RunTask["state"],
  { icon: IconComponent; tone?: TraceTone; status: TraceStatus; stateLabel: string }
>

/** Liste de tâches de la session d'un run, les tâches rangées sous leur phase. */
export function RunProgressList({ tasks }: { tasks: readonly RunTask[] }) {
  return (
    <Trace>
      {/* Clés par rang : la liste arrive entière, deux tâches peuvent porter le même libellé */}
      {nestTasks(tasks).map(({ task, nested }, rank) => (
        <TraceEntry
          key={rank}
          {...TASK_DISPLAYS[task.state]}
          title={task.label}
          durationMs={task.durationMs}
          className={nested ? "ps-6" : undefined}
        />
      ))}
    </Trace>
  )
}
