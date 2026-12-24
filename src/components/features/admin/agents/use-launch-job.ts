import { useCallback, useRef, useState } from "react"
import { toast } from "sonner"

import type { CrmJob } from "@/generated/prisma/client"
import { createIdempotencyKeys, type IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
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

/**
 * Un lancement à la fois, sous la clé de sa demande, oubliée au succès ; un refus passe en toast.
 * Rend ce qui a été lancé, `null` sans lancement.
 */
export function useIdempotentLaunch(launchKeys: IdempotencyKeys) {
  // Garde-fou du double clic : l'appelant ne peut pas toujours désactiver son bouton (la vue détail se ferme avant l'appel).
  const launching = useRef(false)

  return useCallback(
    async <Launched extends { runId: string }>(
      scope: string,
      run: (idempotencyKey: string) => Promise<JobActionResult<Launched>>,
      onLaunched: (runId: string) => void,
    ): Promise<Launched | null> => {
      if (launching.current) return null
      launching.current = true
      try {
        const result = await run(launchKeys.keyFor(scope))
        if (!result.ok) {
          toast.error(result.message)
          return null
        }
        launchKeys.forget(scope)

        onLaunched(result.value.runId)
        return result.value
      } finally {
        launching.current = false
      }
    },
    [launchKeys],
  )
}

/** Rend `true` si le run est lancé. */
export function useLaunchJob(launchKeys: IdempotencyKeys) {
  const { open } = useJobThread()
  const { refresh: refreshRuns } = useActiveRuns()
  const launchOnce = useIdempotentLaunch(launchKeys)

  return useCallback(
    async ({ job, scope, target, run }: JobLaunchRequest): Promise<boolean> => {
      const launched = await launchOnce(scope, run, (runId) => {
        toast.success(JOB_LAUNCHED_TOASTS[job], { description: launchedToastDescription(target) })
        open({ runId, from: JOB_DEFAULT_ORIGINS[job], target, job })
        refreshRuns()
      })
      return launched !== null
    },
    [launchOnce, open, refreshRuns],
  )
}

export function useJobButtonLaunch(job: CrmJob, target: string | null) {
  // Une clé par demande, gardée jusqu'à son succès : un délai dépassé rejoue le même run au prochain clic.
  const [launchKeys] = useState(createIdempotencyKeys)
  const launchAndFollow = useLaunchJob(launchKeys)
  const [launching, setLaunching] = useState(false)

  const launch = async (scope: string, run: JobLaunchRequest["run"]) => {
    setLaunching(true)
    try {
      await launchAndFollow({ job, scope, target, run })
    } finally {
      setLaunching(false)
    }
  }

  return { launching, launch }
}
