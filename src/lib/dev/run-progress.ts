import type { RunStatus } from "@/generated/agent-os"
import { formatStepDuration } from "@/lib/agent-jobs/format-duration"
import type { RunEvent } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { taskProgressLabel } from "@/lib/missions/workstream-view"

export interface RunTask {
  label: string
  state: "pending" | "running" | "done" | "error" | "stopped"
  durationMs: number | null
}

export interface RunAgent {
  id: string
  label: string
  state: "running" | "done" | "error" | "stopped"
  durationMs: number | null
}

/** État que prend ce qui tournait encore quand le run finit. */
type ClosedState = "done" | "error" | "stopped"

/** `null` tant que le run peut avancer. */
export const closedStateOf = (status: RunStatus | null): ClosedState | null => {
  switch (status) {
    case "done":
      return "done"
    case "failed":
      return "error"
    case "interrupted":
      return "stopped"
    case "queued":
    case "running":
    case "waiting":
    case null:
      return null
    default:
      return assertNever(status)
  }
}

export const closeRunning = <T extends RunTask | RunAgent>(
  entry: T,
  closed: ClosedState | null,
): T => (closed !== null && entry.state === "running" ? { ...entry, state: closed } : entry)

/** Les tâches telles que l'état du run les laisse : plus rien ne tourne une fois le run fini, ni remis en file. */
export const tasksAsOf = (
  tasks: readonly RunTask[],
  status: RunStatus | null,
): readonly RunTask[] =>
  tasks.map((task) =>
    status === "queued" && task.state === "running"
      ? { ...task, state: "pending" }
      : closeRunning(task, closedStateOf(status)),
  )

type ListedTask = Extract<RunEvent, { type: "todo" }>["tasks"][number]

const TASK_STATES = {
  pending: "pending",
  in_progress: "running",
  completed: "done",
} as const satisfies Record<ListedTask["status"], RunTask["state"]>

export const toRunTask = ({ label, status, startedAt, finishedAt }: ListedTask): RunTask => ({
  label,
  state: TASK_STATES[status],
  durationMs:
    startedAt === null || finishedAt === null
      ? null
      : Date.parse(finishedAt) - Date.parse(startedAt),
})

// Les phases que `/implement-subproject` écrit dans la liste de la session
const PHASE_LABEL = /^Phase \d+\b/

const isPhase = (task: RunTask): boolean => PHASE_LABEL.test(task.label)

/** La liste n'a pas de niveau : dès qu'elle porte des phases, toute autre ligne va sous la première. */
export function nestTasks(
  tasks: readonly RunTask[],
): readonly { task: RunTask; nested: boolean }[] {
  const [first, ...phases] = tasks.filter(isPhase)
  if (first === undefined) return tasks.map((task) => ({ task, nested: false }))

  return [
    { task: first, nested: false },
    ...tasks.filter((task) => !isPhase(task)).map((task) => ({ task, nested: true })),
    ...phases.map((task) => ({ task, nested: false })),
  ]
}

export interface RunProgress {
  done: number
  running: number
  total: number
}

export const progressOf = (tasks: readonly RunTask[]): RunProgress => ({
  done: tasks.filter((task) => task.state === "done").length,
  running: tasks.filter((task) => task.state === "running").length,
  total: tasks.length,
})

/** Heures d'un run : son premier passage en cours et sa fin, chacune `null` tant qu'elle manque. */
export interface RunTimes {
  startedAt: string | null
  endedAt: string | null
}

const SECOND_MS = 1_000
const MINUTE_MS = 60_000

// La durée d'un run se lit à la minute, en secondes avant la première
const stepOf = (elapsedMs: number): number => (elapsedMs < MINUTE_MS ? SECOND_MS : MINUTE_MS)

/** Attente avant que change la durée affichée d'un run lancé depuis `elapsedMs`. */
export const msToNextStep = (elapsedMs: number): number => {
  const step = stepOf(elapsedMs)
  return step - (elapsedMs % step)
}

const toRunScale = (elapsedMs: number): number => elapsedMs - (elapsedMs % stepOf(elapsedMs))

/** « 2 sur 5 · depuis 1 h 42 » tant que le run avance, « · en 1 h 42 » une fois fini. */
export function progressSummaryOf(
  tasks: readonly RunTask[],
  { startedAt, endedAt }: RunTimes,
  now: number,
): string {
  const count = taskProgressLabel(progressOf(tasks))
  if (startedAt === null) return count

  // L'horloge du navigateur peut retarder sur celle d'agent-os
  const until = endedAt === null ? now : Date.parse(endedAt)
  const elapsed = Math.max(0, until - Date.parse(startedAt))
  return `${count} · ${endedAt === null ? "depuis" : "en"} ${formatStepDuration(toRunScale(elapsed))}`
}
