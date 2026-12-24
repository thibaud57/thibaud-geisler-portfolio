"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteFindingAction } from "@/server/actions/dev-audits"
import type { FindingRow } from "@/server/queries/dev-audits"

export function DeleteFindingDialog({ finding }: { finding: Pick<FindingRow, "id" | "title"> }) {
  return (
    <ConfirmDeleteDialog
      name={finding.title}
      description="Le constat disparaît de l'audit qui l'a relevé. Sa carte, s'il en a une, reste dans le Kanban."
      successMessage="Constat supprimé"
      onDelete={() => deleteFindingAction(finding.id)}
    />
  )
}
