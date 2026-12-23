"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteDevCardAction } from "@/server/actions/dev-cards"
import type { DevCardRow } from "@/server/queries/dev-cards"

export function DeleteDevCardDialog({ card }: { card: Pick<DevCardRow, "id" | "title"> }) {
  return (
    <ConfirmDeleteDialog
      name={card.title}
      description="Cette action est définitive."
      successMessage="Carte supprimée"
      onDelete={() => deleteDevCardAction(card.id)}
    />
  )
}
