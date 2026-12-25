"use client"

import { Trash2 } from "lucide-react"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { RowActionButton } from "@/components/features/admin/table/RowActionButton"
import { statementName } from "@/lib/finances/placement-views"
import { deleteStatementAction } from "@/server/actions/placements"
import { STATEMENT_DENIALS } from "@/server/actions/placements.types"
import type { AdminPlacement } from "@/server/queries/finances"

interface Props {
  placement: AdminPlacement
  statement: AdminPlacement["statements"][number]
}

export function DeleteStatementDialog({ placement, statement }: Props) {
  const name = statementName({ placement, statement })

  return (
    <ConfirmDeleteDialog
      name={name}
      trigger={
        <RowActionButton aria-label={`Supprimer le relevé de ${name}`}>
          <Trash2 className="size-4" />
        </RowActionButton>
      }
      description="Son rapport est supprimé avec lui et le gain du relevé suivant se recalcule : corrigez au besoin le versé de ce dernier."
      successMessage="Relevé supprimé"
      onDelete={() => deleteStatementAction(placement.id, statement.id)}
      denials={STATEMENT_DENIALS}
    />
  )
}
