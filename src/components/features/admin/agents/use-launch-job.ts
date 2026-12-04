import { useCallback, useRef } from "react"
import { toast } from "sonner"

import type { CrmJob } from "@/generated/prisma/client"
import type { IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import {
  JOB_DEFAULT_ORIGINS,
  JOB_LAUNCHED_TOASTS,
  launchedToastDescription,
} from "@/lib/agent-jobs/jobs"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import { useJobThread } from "./AgentPanelProvider"
import { useActiveRuns } from "./ActiveRunsProvider"

interface JobLaunchRequest {
  job: CrmJob
  /** Périmètre de la clé d'idempotence : la même demande rejoue la même clé jusqu'à son succès. */
  scope: string
  /** Le nom affiché dans le toast et le fil, `null` pour un job sans cible. */
  target: string | null
  run: (idempotencyKey: string) => Promise<JobActionResult<{ runId: string }>>
}

/** Rend `true` si le run est lancé. */
export function useLaunchJob(launchKeys: IdempotencyKeys) {
  const { open } = useJobThread()
  const { refresh: refreshRuns } = useActiveRuns()
  // Garde-fou du double clic : l'appelant ne peut pas toujours désactiver son bouton (la vue détail se ferme avant l'appel).
  const launching = useRef(false)

  return useCallback(
    async ({ job, scope, target, run }: JobLaunchRequest): Promise<boolean> => {
      if (launching.current) return false
      launching.current = true
      try {
        const result = await run(launchKeys.keyFor(scope))
        if (!result.ok) {
          toast.error(result.message)
          return false
        }
        launchKeys.forget(scope)

        toast.success(JOB_LAUNCHED_TOASTS[job], { description: launchedToastDescription(target) })
        open({ runId: result.value.runId, from: JOB_DEFAULT_ORIGINS[job], target, job })
        refreshRuns()
        return true
      } finally {
        launching.current = false
      }
    },
    [launchKeys, open, refreshRuns],
  )
}
