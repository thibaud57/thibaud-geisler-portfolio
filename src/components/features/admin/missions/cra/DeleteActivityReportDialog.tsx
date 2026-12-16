"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import type { ActivityReportId } from "@/lib/ids"
import { deleteActivityReportAction } from "@/server/actions/activity-reports"

interface Props {
  // `name` : le mois, déjà formaté, que le titre de la confirmation nomme.
  report: { id: ActivityReportId; name: string }
}

export function DeleteActivityReportDialog({ report }: Props) {
  return (
    <ConfirmDeleteDialog
      name={report.name}
      description="Ses relevés déposés sont supprimés avec lui."
      successMessage="CRA supprimé"
      onDelete={() => deleteActivityReportAction(report.id)}
    />
  )
}
