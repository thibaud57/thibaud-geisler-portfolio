"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { contractDocumentLabel } from "@/lib/missions/mission-view"
import { deleteContractDocumentAction } from "@/server/actions/contract-documents"
import type { ClientMissionDocument } from "@/server/queries/missions"

interface Props {
  document: ClientMissionDocument
}

export function DeleteContractDocumentDialog({ document }: Props) {
  return (
    <ConfirmDeleteDialog
      name={contractDocumentLabel(document)}
      description={document.fileKey ? "Le fichier déposé est supprimé avec la pièce." : undefined}
      successMessage="Pièce supprimée"
      denials={{ document_in_use: "Une phase pointe cette pièce." }}
      onDelete={() => deleteContractDocumentAction(document.id)}
    />
  )
}
