import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { sessionProgressOf, type RunTask } from "@/lib/agent-jobs/run-progress"

/** Avancement d'un run en anneau, à côté de son état en liste ou sur une carte ; rien sans liste de tâches. */
export function RunProgressRing({ tasks }: { tasks: readonly RunTask[] | null }) {
  const progress = sessionProgressOf(tasks)
  if (progress === null) return null

  return (
    <ProgressCircle value={progress.done} max={progress.total} label={progress.label} size="sm" />
  )
}
