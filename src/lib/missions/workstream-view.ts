import type { WorkstreamStatus } from "@/generated/prisma/client"
import { groupByStatus } from "@/lib/admin/board-columns"
import { compareWorkstreams, type taskProgress } from "@/lib/missions/workstreams"

export const WORKSTREAM_BOARD_ORDER: readonly WorkstreamStatus[] = [
  "BACKLOG",
  "EN_COURS",
  "FAIT",
  "EN_PAUSE",
  "ABANDONNE",
]

type BoardRowLike = Parameters<typeof compareWorkstreams>[0] & { status: WorkstreamStatus }

export function boardColumns<T extends BoardRowLike>(
  rows: readonly T[],
): { status: WorkstreamStatus; items: T[] }[] {
  return groupByStatus(WORKSTREAM_BOARD_ORDER, rows.toSorted(compareWorkstreams))
}

type TaskProgress = ReturnType<typeof taskProgress>

export const taskProgressLabel = ({ done, total }: TaskProgress): string => `${done} sur ${total}`

// Seul un passage à « Fait » signale les tâches restées ouvertes.
export function openTasksMessage(
  status: WorkstreamStatus,
  progress: TaskProgress,
): string | undefined {
  const open = status === "FAIT" ? progress.total - progress.done : 0
  if (open === 0) return undefined
  return open === 1 ? "1 tâche reste ouverte" : `${open} tâches restent ouvertes`
}
