"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import type { WorkstreamId } from "@/lib/ids"
import { deleteWorkstreamAction } from "@/server/actions/workstreams"

interface Props {
  workstream: { id: WorkstreamId; title: string }
}

export function DeleteWorkstreamDialog({ workstream }: Props) {
  return (
    <ConfirmDeleteDialog
      name={workstream.title}
      description="Ses tâches, livrables, points ouverts et notes disparaissent avec lui, fichiers compris. Pour un chantier arrêté, préférez le statut « Abandonné »."
      successMessage="Chantier supprimé"
      onDelete={() => deleteWorkstreamAction(workstream.id)}
    />
  )
}
