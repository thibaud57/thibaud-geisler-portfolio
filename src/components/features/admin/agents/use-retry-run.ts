import { useCallback } from "react"
import { toast } from "sonner"

import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { useDevRunThread } from "@/components/features/admin/agents/AgentPanelProvider"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import type { DevCardId, DevSpecSessionId } from "@/lib/ids"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

// Hors du composant : le panneau se démonte au premier clic, une relance encore en vol y reste cliquable
const retrying = new Set<Retry["id"]>()

interface Retry {
  /** Ce qui est relancé : une relance en vol l'est une seule fois. */
  readonly id: DevCardId | DevSpecSessionId
  readonly retry: () => Promise<JobActionResult<{ runId: string }>>
  readonly toastTitle: string
  readonly target: string
}

/** « Relancer » un run de dev qui garde son identifiant. */
export function useRetryRun() {
  const { reopen } = useDevRunThread()
  const { refresh } = useActiveRuns()

  return useCallback(
    async ({ id, retry, toastTitle, target }: Retry): Promise<void> => {
      if (retrying.has(id)) return
      retrying.add(id)
      const result = await retry().finally(() => {
        retrying.delete(id)
      })
      // Même refusée : le run a bougé depuis la lecture qui offrait « Relancer »
      refresh()
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success(toastTitle, { description: joinParts(target, RUN_STATUS_LABELS.queued) })
      // La relance garde le run : son fil resté ouvert se remonte pour rouvrir le flux
      reopen(result.value.runId)
    },
    [reopen, refresh],
  )
}
