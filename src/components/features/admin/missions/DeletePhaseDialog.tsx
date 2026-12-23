"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteMissionPhaseAction } from "@/server/actions/mission-phases"
import type { ClientMissionPhase } from "@/server/queries/missions"

interface Props {
  phase: ClientMissionPhase
}

export function DeletePhaseDialog({ phase }: Props) {
  return (
    <ConfirmDeleteDialog
      name={phase.label}
      description="Une phase terminée se garde : c'est l'historique du contrat. Sa pièce reste chez le cocontractant."
      successMessage="Phase supprimée"
      denials={{
        has_activity_reports: "Des CRA sont rattachés à cette phase.",
        has_invoices: "Des factures sont rattachées à cette phase.",
      }}
      onDelete={() => deleteMissionPhaseAction(phase.id)}
    />
  )
}
