"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { DEV_CARD_ENGAGED_TOAST } from "@/lib/admin/toasts"
import { isEngagingRun } from "@/lib/dev/card-runs"
import { deleteDevCardAction } from "@/server/actions/dev-cards"
import type { DevCardRow } from "@/server/queries/dev-cards"

export function DeleteDevCardDialog({ card }: { card: Pick<DevCardRow, "id" | "title" | "run"> }) {
  return (
    <ConfirmDeleteDialog
      name={card.title}
      description="Cette action est définitive."
      denied={isEngagingRun(card.run) ? DEV_CARD_ENGAGED_TOAST : null}
      successMessage="Carte supprimée"
      denials={{ run_not_settled: DEV_CARD_ENGAGED_TOAST }}
      onDelete={() => deleteDevCardAction(card.id)}
    />
  )
}
