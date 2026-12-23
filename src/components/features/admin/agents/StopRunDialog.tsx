"use client"

import { toast } from "sonner"

import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { RunConfirmDialog } from "@/components/features/admin/agents/RunConfirmDialog"
import type { StopOutcomeName } from "@/generated/agent-os/types.gen"
import { assertNever } from "@/lib/assert-never"
import { stopJobRun } from "@/server/actions/agent-jobs"

interface StopRunTarget {
  runId: string
  /** Libellé du run suivi de sa cible, par exemple « Enrichissement · Acme » : le titre nomme l'élément. */
  name: string
}

/** `stopped` : l'arrêt est demandé ; `dismissed` : annulé, ou modale fermée sans confirmation. */
export type StopCloseReason = "stopped" | "dismissed"

interface Props {
  /** `null` : la modale est fermée. */
  target: StopRunTarget | null
  /** Ce que l'arrêt fait à ce run, avant confirmation. */
  description: string
  /** Toast d'un arrêt qui attend la fin de l'étape en cours. */
  requestedToast: string
  onClose: (reason: StopCloseReason) => void
}

// `abort_requested` : le run n'est pas encore interrompu, son statut final arrive par le fil
function toastStopOutcome(outcome: StopOutcomeName, name: string, requestedToast: string): void {
  switch (outcome) {
    case "interrupted":
      toast.success("Run arrêté", { description: `${name} · Interrompu` })
      return
    case "abort_requested":
      toast.success("Arrêt demandé", { description: requestedToast })
      return
    case "already_finished":
      toast.success("Run déjà terminé", { description: name })
      return
    default:
      return assertNever(outcome)
  }
}

export function StopRunDialog({ target, description, requestedToast, onClose }: Props) {
  const { refresh: refreshRuns } = useActiveRuns()

  return (
    <RunConfirmDialog
      target={target}
      title={(shown) => <>Arrêter le run de « {shown.name} » ?</>}
      description={description}
      actionLabel="Arrêter le run"
      act={(shown) => stopJobRun(shown.runId)}
      onDone={({ outcome }, shown) => {
        toastStopOutcome(outcome, shown.name, requestedToast)
        onClose("stopped")
        refreshRuns({ force: true })
      }}
      onDismiss={() => {
        onClose("dismissed")
      }}
    />
  )
}
