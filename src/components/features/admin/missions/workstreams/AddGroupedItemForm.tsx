"use client"

import { useActionState, useId, useState } from "react"

import { ItemAddForm } from "@/components/features/admin/display/ItemRow"
import { GroupedItemFields } from "@/components/features/admin/missions/workstreams/GroupedItemFields"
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

// Ajout d'une tâche ou d'un livrable : un libellé et un groupe.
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
    <ItemAddForm onSubmit={handleSubmit} pending={pending} submitLabel={copy.submitLabel}>
      {(action) => (
        <GroupedItemFields
          formId={formId}
          label={{
            "aria-label": copy.ariaLabel,
            placeholder: copy.placeholder,
            value: label,
            onChange: (event) => {
              setLabel(event.target.value)
            },
          }}
          groups={groups}
          errors={state.errors}
          actions={action}
        />
      )}
    </ItemAddForm>
  )
}
