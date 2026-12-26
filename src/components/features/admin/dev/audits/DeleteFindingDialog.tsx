"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteFindingAction } from "@/server/actions/dev-audits"
import type { FindingRow } from "@/server/queries/dev-audits"

export function DeleteFindingDialog({ finding }: { finding: Pick<FindingRow, "id" | "title"> }) {
  return (
    <ConfirmDeleteDialog
      name={finding.title}
      description="Le constat disparaît de son audit, la carte créée depuis lui reste dans le Kanban."
      successMessage="Constat supprimé"
      onDelete={() => deleteFindingAction(finding.id)}
    />
  )
}
