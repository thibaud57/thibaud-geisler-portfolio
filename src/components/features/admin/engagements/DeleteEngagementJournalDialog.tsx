"use client"

import { Trash2 } from "lucide-react"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { Button } from "@/components/ui/button"
import { engagementSubject } from "@/lib/crm/engagements"
import { deleteEngagementJournalAction } from "@/server/actions/engagements"
import type { EngagementRow } from "@/server/queries/engagements"

interface Props {
  engagement: Pick<EngagementRow, "id" | "title" | "journal"> & {
    readonly company: { readonly name: string } | null
  }
  // `row` : la corbeille d'une ligne de liste ; `card` : le bouton de la carte Journal.
  variant: "row" | "card"
}

export function DeleteEngagementJournalDialog({ engagement, variant }: Props) {
  const subject = engagementSubject(engagement)
  const disabled = engagement.journal === null

  return (
    <ConfirmDeleteDialog
      name={`Journal de ${subject}`}
      trigger={
        variant === "row" ? (
          <RowActionButton aria-label={`Supprimer le journal de ${subject}`} disabled={disabled}>
            <Trash2 className="size-4" />
          </RowActionButton>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Supprimer le journal"
            disabled={disabled}
          >
            <Trash2 aria-hidden />
          </Button>
        )
      }
      description="Le bilan et les notes sont supprimés. L'opportunité reste au CRM."
      successMessage="Journal supprimé"
      onDelete={() => deleteEngagementJournalAction(engagement.id)}
    />
  )
}
