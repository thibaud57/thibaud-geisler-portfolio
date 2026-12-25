"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deletePlacementAction } from "@/server/actions/placements"
import type { AdminPlacement } from "@/server/queries/finances"

export function DeletePlacementDialog({ placement }: { placement: AdminPlacement }) {
  return (
    <ConfirmDeleteDialog
      name={placement.name}
      description="Ses relevés et leurs rapports sont supprimés, son versement sort du budget. Un placement soldé se garde avec le statut « Clôturé »."
      successMessage="Placement supprimé"
      onDelete={() => deletePlacementAction(placement.id)}
    />
  )
}
