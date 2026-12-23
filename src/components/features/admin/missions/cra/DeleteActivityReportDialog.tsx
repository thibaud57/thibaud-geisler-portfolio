"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import type { ActivityReportId } from "@/lib/ids"
import { deleteActivityReportAction } from "@/server/actions/activity-reports"

const FILES_DELETED = "Ses relevés déposés sont supprimés avec lui."

interface Props {
  // `name` : le mois, déjà formaté, que le titre de la confirmation nomme.
  report: { id: ActivityReportId; name: string; invoiced: boolean }
}

export function DeleteActivityReportDialog({ report }: Props) {
  return (
    <ConfirmDeleteDialog
      name={report.name}
      description={
        report.invoiced
          ? `${FILES_DELETED} La facture de ce mois reste enregistrée.`
          : FILES_DELETED
      }
      successMessage="CRA supprimé"
      onDelete={() => deleteActivityReportAction(report.id)}
    />
  )
}
