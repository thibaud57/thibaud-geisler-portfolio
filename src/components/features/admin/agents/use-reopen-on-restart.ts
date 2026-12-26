import { useEffect, useRef } from "react"

import type { RunStatus } from "@/generated/agent-os"
import { isFailedRunStatus } from "@/lib/agent-os/run-events"

import { useActiveRuns } from "./ActiveRunsProvider"

/**
 * Rouvre le fil d'un run échoué ou arrêté qu'une relance faite ailleurs (Telegram, un autre onglet) a fait repartir :
 * son flux est clos, seule la lecture périodique des runs le dit.
 */
export function useReopenOnRestart(
  runId: string,
  status: RunStatus | null,
  onRestart: (runId: string) => void,
): void {
  const { runs } = useActiveRuns()
  const listed = runs.find((run) => run.runId === runId)?.status ?? null
  // Une lecture plus ancienne que l'échec dit encore « en cours » : seul un passage vu en échec compte
  const listedAsFailed = useRef(false)

  useEffect(() => {
    if (listed !== null && isFailedRunStatus(listed)) {
      listedAsFailed.current = true
      return
    }
    if (!listedAsFailed.current || status === null) return
    listedAsFailed.current = false
    // Sorti de la liste compris : la relance a pu finir entre deux lectures
    if (isFailedRunStatus(status)) onRestart(runId)
  }, [runId, listed, status, onRestart])
}
