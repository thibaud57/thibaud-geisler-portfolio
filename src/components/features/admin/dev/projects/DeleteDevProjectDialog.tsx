"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteDevProjectAction } from "@/server/actions/dev-projects"
import type { DevProjectRow } from "@/server/queries/dev-projects"

export function DeleteDevProjectDialog({
  project,
}: {
  project: Pick<DevProjectRow, "id" | "name">
}) {
  return (
    <ConfirmDeleteDialog
      name={project.name}
      description="Son journal est supprimé avec lui."
      successMessage="Projet supprimé"
      denials={{
        has_cards: "Ce projet a des cartes : archivez-le.",
        has_audits: "Ce projet a des audits : archivez-le.",
        has_sessions: "Ce projet a des sessions : archivez-le.",
      }}
      onDelete={() => deleteDevProjectAction(project.id)}
    />
  )
}
