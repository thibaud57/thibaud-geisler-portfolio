"use client"

import { useState, useTransition, type MouseEvent } from "react"
import { TriangleAlert } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import type { StopOutcomeName } from "@/generated/agent-os/types.gen"
import { assertNever } from "@/lib/assert-never"
import { stopJobRun } from "@/server/actions/agent-jobs"
import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"

interface StopRunTarget {
  runId: string
  /** Libellé du job suivi de sa cible, par exemple « Enrichissement · Acme » : le titre nomme l'élément. */
  name: string
}

/** `stopped` : l'arrêt est demandé ; `dismissed` : annulé, ou modale fermée sans confirmation. */
export type StopCloseReason = "stopped" | "dismissed"

interface Props {
  /** `null` : la modale est fermée. */
  target: StopRunTarget | null
  onClose: (reason: StopCloseReason) => void
}

// `abort_requested` : le run n'est pas encore interrompu, son statut final arrive par le fil
function toastStopOutcome(outcome: StopOutcomeName, name: string): void {
  switch (outcome) {
    case "interrupted":
      toast.success("Run arrêté", { description: `${name} · Interrompu` })
      return
    case "abort_requested":
      toast.success("Arrêt demandé", {
        description: "Le job s'arrête à la fin de l'étape en cours.",
      })
      return
    case "already_finished":
      toast.success("Run déjà terminé", { description: name })
      return
    default:
      return assertNever(outcome)
  }
}

interface ContentProps {
  shown: StopRunTarget
  open: boolean
  onClose: (reason: StopCloseReason) => void
}

function StopRunAlert({ shown, open, onClose }: ContentProps) {
  const { refresh: refreshRuns } = useActiveRuns()
  const [pending, startTransition] = useTransition()

  // AlertDialogAction ferme la modale par défaut : elle ne se ferme qu'une fois l'arrêt demandé
  const handleConfirm = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    startTransition(async () => {
      const result = await stopJobRun(shown.runId)
      if (!result.ok) {
        toast.error(result.message)
        return
      }

      toastStopOutcome(result.value.outcome, shown.name)
      onClose("stopped")
      refreshRuns({ force: true })
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose("dismissed")
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia>
            <TriangleAlert className="size-8 text-destructive" />
          </AlertDialogMedia>
          <AlertDialogTitle>Arrêter le run de « {shown.name} » ?</AlertDialogTitle>
          <AlertDialogDescription>
            Le job s&apos;interrompt tout de suite. Les écritures déjà acceptées restent, son bouton
            en lance un nouveau.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Annuler</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={pending} onClick={handleConfirm}>
            Arrêter le run
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function StopRunDialog({ target, onClose }: Props) {
  // La cible reste affichée pendant l'animation de fermeture : le parent la remet à `null` dès le clic.
  const [shown, setShown] = useState<StopRunTarget | null>(null)
  if (target && target !== shown) setShown(target)

  return shown === null ? null : (
    <StopRunAlert shown={shown} open={target !== null} onClose={onClose} />
  )
}
