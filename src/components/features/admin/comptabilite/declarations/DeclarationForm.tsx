"use client"

import { useActionState, useId, useState, type ReactNode } from "react"

import { FileDropZone } from "@/components/features/admin/form/FileDropZone"
import { FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { OptionalDateField } from "@/components/features/admin/form/OptionalDateField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { acceptAttribute, acceptedFilesHint } from "@/lib/accepted-files"
import type { DeclarationRow } from "@/lib/comptabilite/declaration-views"
import { DECLARATION_FIELD_LABELS as LABELS } from "@/lib/comptabilite/declarations"
import { dateOnlyToLocal } from "@/lib/date-time"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { MISSION_DOCUMENT_EXTENSIONS } from "@/lib/missions/document-files"
import {
  initialDeclarationFormState,
  type DeclarationFormState,
} from "@/server/actions/declarations.types"

const FILE_ACCEPT = acceptAttribute(MISSION_DOCUMENT_EXTENSIONS)
const FILE_HINT = acceptedFilesHint(MISSION_DOCUMENT_EXTENSIONS, MAX_FILE_BYTES)

type Errors = DeclarationFormState["errors"]

interface DayFieldProps {
  formId: string
  name: "declaredOn" | "debitedOn" | "dueOn"
  initial: Date | null | undefined
  errors: Errors
}

function DayField({ formId, name, initial, errors }: DayFieldProps) {
  const [value, setValue] = useState(() => (initial ? dateOnlyToLocal(initial) : undefined))

  return (
    <OptionalDateField
      id={`${formId}-${name}`}
      name={name}
      label={LABELS[name]}
      value={value}
      onChange={setValue}
      errors={errors[name]}
    />
  )
}

interface Props {
  title: string
  description: string
  action: (state: DeclarationFormState, formData: FormData) => Promise<DeclarationFormState>
  record: DeclarationRow["record"]
  dueOn: Date | null
  // Montant saisi propre à la vue, en pleine largeur entre l'échéance et les notes.
  amountField?: (id: string, errors: Errors) => ReactNode
  onDone: () => void
}

// Suivi, notes et justificatif d'une période : le formulaire des deux vues.
export function DeclarationForm({
  title,
  description,
  action,
  record,
  dueOn,
  amountField,
  onDone,
}: Props) {
  const formId = useId()
  const [file, setFile] = useState<File | null>(null)
  const [state, submitAction, pending] = useActionState(action, initialDeclarationFormState)
  const { errors } = state

  useSaveFeedback(state, {
    saved: "Déclaration mise à jour",
    onSaved: onDone,
    gone: { code: "period_not_found", toast: "Cette période n'est plus dans la liste" },
  })

  // L'input file n'a pas de name : le fichier est posé ici.
  const handleSubmit = useFormActionSubmit(submitAction, (formData) => {
    if (file) formData.set("file", file)
    return true
  })

  return (
    <FormDialogForm
      title={title}
      description={description}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={record} />
      <DayField formId={formId} name="declaredOn" initial={record?.declaredOn} errors={errors} />
      <DayField formId={formId} name="debitedOn" initial={record?.debitedOn} errors={errors} />
      <div className="sm:col-span-2">
        <DayField formId={formId} name="dueOn" initial={dueOn} errors={errors} />
      </div>
      {amountField ? (
        <div className="sm:col-span-2">{amountField(`${formId}-amount`, errors)}</div>
      ) : null}
      <div className="sm:col-span-2">
        <NotesField
          id={`${formId}-notes`}
          label={LABELS.notes}
          defaultValue={record?.notes}
          errors={errors.notes}
        />
      </div>
      <div className="sm:col-span-2">
        <FileDropZone
          id={`${formId}-file`}
          accept={FILE_ACCEPT}
          hint={FILE_HINT}
          currentFileName={record?.file?.fileName}
          file={file}
          onSelect={setFile}
          errors={errors.file}
        />
      </div>
    </FormDialogForm>
  )
}
