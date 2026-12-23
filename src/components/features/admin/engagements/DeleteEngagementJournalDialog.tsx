"use client"

import { Trash2 } from "lucide-react"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { engagementSubject } from "@/lib/crm/engagements"
import { deleteEngagementJournalAction } from "@/server/actions/engagements"
import type { EngagementRow } from "@/server/queries/engagements"

interface Props {
  engagement: Pick<EngagementRow, "id" | "title" | "journal"> & {
    readonly company: { readonly name: string } | null
  }
}

export function DeleteEngagementJournalDialog({ engagement }: Props) {
  const subject = engagementSubject(engagement)

  return (
    <ConfirmDeleteDialog
      name={`Journal de ${subject}`}
      trigger={
        <RowActionButton
          aria-label={`Supprimer le journal de ${subject}`}
          disabled={engagement.journal === null}
        >
          <Trash2 className="size-4" />
        </RowActionButton>
      }
      description="Le bilan et les notes sont supprimés. L'opportunité reste au CRM."
      successMessage="Journal supprimé"
      onDelete={() => deleteEngagementJournalAction(engagement.id)}
    />
  )
}
