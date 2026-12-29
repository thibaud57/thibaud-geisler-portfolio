"use client"

import { useActionState, useId, useState } from "react"

import { FileDropZone } from "@/components/features/admin/form/FileDropZone"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { acceptAttribute, acceptedFilesHint } from "@/lib/accepted-files"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { MISSION_DOCUMENT_EXTENSIONS } from "@/lib/missions/document-files"
import { addLoanDocumentAction } from "@/server/actions/loans"
import { initialLoanDocumentFormState } from "@/server/actions/loans.types"
import type { AdminLoan } from "@/server/queries/finances"

const ACCEPT = acceptAttribute(MISSION_DOCUMENT_EXTENSIONS)
const HINT = acceptedFilesHint(MISSION_DOCUMENT_EXTENSIONS, MAX_FILE_BYTES)

interface Props {
  loan: AdminLoan
  onClose: () => void
  onSaved: () => void
}

export function LoanDocumentDialog({ onClose, ...form }: Props) {
  return (
    <FormDialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      {(onDone) => <LoanDocumentForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

type FormProps = Omit<Props, "onClose"> & { onDone: () => void }

function LoanDocumentForm({ loan, onSaved, onDone }: FormProps) {
  const formId = useId()
  const [file, setFile] = useState<File | null>(null)
  const [state, submitAction, pending] = useActionState(
    addLoanDocumentAction.bind(null, loan.id),
    initialLoanDocumentFormState,
  )

  useSaveFeedback(state, {
    saved: "Document déposé",
    onSaved: () => {
      onSaved()
      onDone()
    },
    gone: { code: "loan_not_found", toast: "Ce prêt a été supprimé" },
  })

  // L'input file n'a pas de name : le fichier de l'état React est posé ici.
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    if (file) formData.set("file", file)
    return true
  })

  return (
    <FormDialogForm
      title="Déposer un document"
      description={loan.name}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="sm:col-span-2">
        <FileDropZone
          id={`${formId}-file`}
          accept={ACCEPT}
          hint={HINT}
          file={file}
          onSelect={setFile}
          errors={state.errors.file}
        />
      </div>
    </FormDialogForm>
  )
}
