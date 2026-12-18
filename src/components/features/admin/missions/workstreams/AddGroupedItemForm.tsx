"use client"

import { useActionState, useId, useState } from "react"

import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { GroupField } from "@/components/features/admin/missions/workstreams/GroupField"
import { FormField } from "@/components/ui/form-field"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import type { FormOutcome } from "@/lib/form-state"
import type { WorkstreamId } from "@/lib/ids"

type AddGroupedItemState = FormOutcome<string> & {
  readonly errors: { readonly label?: readonly string[]; readonly group?: readonly string[] }
}

interface AddGroupedItemFormProps<TState extends AddGroupedItemState> {
  workstreamId: WorkstreamId
  groups: readonly string[]
  action: (workstreamId: WorkstreamId, prevState: TState, formData: FormData) => Promise<TState>
  initialState: Awaited<TState>
  copy: { ariaLabel: string; placeholder: string; submitLabel: string; saved: string }
}

// Ajout d'une tâche ou d'un livrable : un libellé et un groupe, Entrée valide.
export function AddGroupedItemForm<TState extends AddGroupedItemState>({
  workstreamId,
  groups,
  action,
  initialState,
  copy,
}: AddGroupedItemFormProps<TState>) {
  const formId = useId()
  const [state, formAction, pending] = useActionState<TState, FormData>(
    action.bind(null, workstreamId),
    initialState,
  )
  const handleSubmit = useFormActionSubmit(formAction)
  // Contrôlé : sans reset du formulaire, le libellé ne se vide qu'une fois l'élément enregistré.
  const [label, setLabel] = useState("")

  useSaveFeedback(state, {
    saved: copy.saved,
    onSaved: () => {
      setLabel("")
    },
    gone: { code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST },
  })

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-2 sm:grid-cols-2">
      <FieldInput
        id={`${formId}-label`}
        name="label"
        aria-label={copy.ariaLabel}
        value={label}
        onChange={(event) => {
          setLabel(event.target.value)
        }}
        placeholder={copy.placeholder}
        autoComplete="off"
        errors={state.errors.label}
      />
      <FormField id={`${formId}-group`} errors={state.errors.group}>
        <GroupField id={`${formId}-group`} name="group" groups={groups} />
      </FormField>
      {/* Deux champs texte : sans bouton d'envoi, Entrée ne soumettrait pas le formulaire. */}
      <button type="submit" tabIndex={-1} className="sr-only" disabled={pending}>
        {copy.submitLabel}
      </button>
    </form>
  )
}
