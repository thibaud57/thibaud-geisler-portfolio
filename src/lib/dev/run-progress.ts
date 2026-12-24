import type { RunStatus } from "@/generated/agent-os"
import { formatStepDuration } from "@/lib/agent-jobs/format-duration"
import type { ThreadEntry } from "@/lib/agent-jobs/thread"
import { isActiveRunStatus, type RunEvent } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { taskProgressLabel } from "@/lib/missions/workstream-view"

export interface RunTask {
  label: string
  state: "pending" | "running" | "done" | "error" | "stopped"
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

export const closeRunning = <T extends { state: RunTask["state"] }>(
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

/** Tâche à montrer seule : en cours ou coupée, à défaut la prochaine à faire, `null` toutes faites. */
export function currentTaskOf(tasks: readonly RunTask[]): RunTask | null {
  // Les tâches devant leur phase : quand les deux sont en cours, la tâche dit où en est le run
  const candidates = [...tasks.filter((task) => !isPhase(task)), ...tasks.filter(isPhase)]

  return (
    candidates.find((task) => task.state !== "pending" && task.state !== "done") ??
    candidates.find((task) => task.state === "pending") ??
    null
  )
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

/** L'anneau d'un run en liste ou sur le board, `null` sans liste de tâches. */
export function sessionProgressOf(tasks: readonly RunTask[] | null) {
  if (tasks === null) return null
  const progress = progressOf(tasks)
  return { ...progress, label: `Tâches de la session : ${taskProgressLabel(progress)}` }
}

/** Heures d'un run : son premier passage en cours et sa fin, chacune `null` tant qu'elle manque. */
export interface RunTimes {
  startedAt: string | null
  endedAt: string | null
}

/** Heures du dernier run d'une chaîne. */
export function runTimesOf(entries: readonly ThreadEntry[]): RunTimes {
  const runId = entries.at(-1)?.runId
  const statuses = entries.flatMap((entry) =>
    entry.runId === runId && entry.event.type === "status" ? [entry.event] : [],
  )
  const last = statuses.at(-1)

  return {
    // Le premier passage en `running` : une relance ou une reprise après question ne déplace pas le départ
    startedAt: statuses.find((event) => event.status === "running")?.at ?? null,
    endedAt: last === undefined || isActiveRunStatus(last.status) ? null : last.at,
  }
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

/** La durée d'un run telle qu'elle s'affiche, « 1 h 42 ». */
export const formatRunDuration = (elapsedMs: number): string =>
  formatStepDuration(elapsedMs - (elapsedMs % stepOf(elapsedMs)))

/** « depuis 1 h 42 » tant que le run avance, « en 1 h 42 » une fois fini, `null` sans départ. */
export function runDurationOf({ startedAt, endedAt }: RunTimes, now: number): string | null {
  if (startedAt === null) return null

  // L'horloge du navigateur peut retarder sur celle d'agent-os
  const until = endedAt === null ? now : Date.parse(endedAt)
  const elapsed = Math.max(0, until - Date.parse(startedAt))
  return `${endedAt === null ? "depuis" : "en"} ${formatRunDuration(elapsed)}`
}

/** « 2 sur 5 · depuis 1 h 42 », le compte seul sans durée. */
export function progressSummaryOf(tasks: readonly RunTask[], times: RunTimes, now: number): string {
  const count = taskProgressLabel(progressOf(tasks))
  const duration = runDurationOf(times, now)
  return duration === null ? count : `${count} · ${duration}`
}
