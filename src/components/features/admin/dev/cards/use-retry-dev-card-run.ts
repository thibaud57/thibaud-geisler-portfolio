import { useCallback } from "react"
import { toast } from "sonner"

import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { useDevRunThread } from "@/components/features/admin/agents/AgentPanelProvider"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { devCardRef } from "@/lib/dev/dev-cards"
import { retryDevCardRun } from "@/server/actions/dev-card-runs"
import type { DevCardRow } from "@/server/queries/dev-cards"

// Hors du composant : le panneau se démonte au premier clic, une relance encore en vol y reste cliquable
const retrying = new Set<DevCardRow["id"]>()

/** « Relancer » le run d'une carte, depuis sa fiche comme depuis le panneau des runs. */
export function useRetryDevCardRun() {
  const { reopen } = useDevRunThread()
  const { refresh } = useActiveRuns()

  return useCallback(
    async ({ id, number }: Pick<DevCardRow, "id" | "number">): Promise<void> => {
      if (retrying.has(id)) return
      retrying.add(id)
      const result = await retryDevCardRun(id).finally(() => {
        retrying.delete(id)
      })
      // Même refusée : le run a bougé depuis la lecture qui offrait « Relancer »
      refresh()
      if (!result.ok) {
        toast.error(result.message)
        return
      }
      toast.success("Run relancé", {
        description: joinParts(devCardRef(number), RUN_STATUS_LABELS.queued),
      })
      // La relance garde le run : son fil resté ouvert se remonte pour rouvrir le flux
      reopen(result.value.runId)
    },
    [reopen, refresh],
  )
}
