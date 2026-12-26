"use client"

import { CircleCheck, ListTodo } from "lucide-react"

import {
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
} from "@/components/ui/trace"
import {
  currentTaskOf,
  progressSummaryOf,
  runDurationOf,
  type RunTask,
  type RunTimes,
} from "@/lib/agent-jobs/run-progress"

import { RunProgressList, TASK_DISPLAYS } from "./RunProgressList"
import { TRACE_TARGET, TraceEntry } from "./TraceEntry"
import { useRunClock } from "./use-run-clock"

interface SummaryProps {
  tasks: readonly RunTask[]
  times: RunTimes
}

// Seuls ces deux textes suivent l'horloge : le reste du fil n'est pas rendu à chaque minute
function ProgressSummary({ tasks, times }: SummaryProps) {
  const now = useRunClock(times)
  return progressSummaryOf(tasks, times, now)
}

function RunDuration({ times }: { times: RunTimes }) {
  const now = useRunClock(times)
  return runDurationOf(times, now)
}

// Une tâche coupée garde le glyphe que la liste lui donne
const headDisplayOf = (state: RunTask["state"], working: boolean) =>
  state === "error" || state === "stopped"
    ? TASK_DISPLAYS[state]
    : {
        icon: ListTodo,
        status: working ? ("running" as const) : undefined,
        stateLabel: TASK_DISPLAYS[state].stateLabel,
      }

const allDoneTitle = (count: number): string =>
  count === 1 ? "1 tâche terminée" : `${count} tâches terminées`

// Le contenu d'un repli ne se rétrécit pas seul : il passe en colonne pour que la liste défile sous la ligne
const SCROLLING_CONTENT =
  "min-h-0 *:data-[slot=trace-collapsible-content]:flex *:data-[slot=trace-collapsible-content]:min-h-0 *:data-[slot=trace-collapsible-content]:flex-col"

interface Props extends SummaryProps {
  /** Le run travaille : la ligne brille. */
  working: boolean
}

/** Avancement d'une session, épinglé sous l'en-tête de sa fenêtre : sa tâche du moment, dépliable sur la liste. */
export function RunProgressStrip({ tasks, times, working }: Props) {
  if (tasks.length === 0) return null
  const current = currentTaskOf(tasks)

  return (
    <section
      aria-label="Avancement"
      // Le plancher tient la ligne repliée : sous une saisie haute, la moitié du corps ne la contient plus
      className="flex max-h-1/2 min-h-9 shrink-0 flex-col border-b border-border px-3 py-2"
    >
      <TraceCollapsible className={SCROLLING_CONTENT}>
        <TraceCollapsibleTrigger className={TRACE_TARGET}>
          {current === null ? (
            <TraceEntry
              icon={CircleCheck}
              tone="success"
              title={allDoneTitle(tasks.length)}
              // Sans départ, pas de description vide devant le chevron
              description={times.startedAt === null ? null : <RunDuration times={times} />}
              durationMs={null}
            />
          ) : (
            <TraceEntry
              {...headDisplayOf(current.state, working)}
              title={current.label}
              description={<ProgressSummary tasks={tasks} times={times} />}
              durationMs={null}
            />
          )}
        </TraceCollapsibleTrigger>
        <TraceCollapsibleContent className="min-h-0 scrollbar-thin overflow-y-auto overscroll-contain">
          <RunProgressList tasks={tasks} />
        </TraceCollapsibleContent>
      </TraceCollapsible>
    </section>
  )
}
