"use client"

import { useActionState, useId } from "react"

import { InlineForm, ItemFields, ItemTextField } from "@/components/features/admin/display/ItemRow"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback, type SaveFeedbackOptions } from "@/hooks/use-save-feedback"
import { EPIC_GONE_TOAST, WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import type { WorkstreamEpicId, WorkstreamId } from "@/lib/ids"
import { addEpicAction, renameEpicAction } from "@/server/actions/workstream-items"
import {
  initialEpicFormState,
  type EpicFormMessage,
  type EpicFormState,
} from "@/server/actions/workstream-items.types"
import type { WorkstreamEpicItem } from "@/server/queries/workstreams"

interface NewEpicFormProps {
  workstreamId: WorkstreamId
  onCreated: (id: WorkstreamEpicId) => void
  onDone: () => void
}

export function NewEpicForm({ workstreamId, onCreated, onDone }: NewEpicFormProps) {
  return (
    <EpicNameForm
      action={addEpicAction.bind(null, workstreamId)}
      defaultName=""
      saved="Epic créé"
      gone={{ code: "workstream_not_found", toast: WORKSTREAM_GONE_TOAST }}
      onSaved={onCreated}
      onDone={onDone}
    />
  )
}

export function RenameEpicForm({ epic, onDone }: { epic: WorkstreamEpicItem; onDone: () => void }) {
  return (
    <EpicNameForm
      action={renameEpicAction.bind(null, epic.id)}
      defaultName={epic.name}
      saved="Epic mis à jour"
      gone={{ code: "epic_not_found", toast: EPIC_GONE_TOAST }}
      onDone={onDone}
    />
  )
}

interface EpicNameFormProps {
  action: (prevState: EpicFormState, formData: FormData) => Promise<EpicFormState>
  defaultName: string
  saved: string
  gone: NonNullable<SaveFeedbackOptions<EpicFormMessage>["gone"]>
  onSaved?: (id: WorkstreamEpicId) => void
  onDone: () => void
}

// Un epic n'a que son nom : une rangée, à la création comme au renommage.
function EpicNameForm({ action, defaultName, saved, gone, onSaved, onDone }: EpicNameFormProps) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(action, initialEpicFormState)
  // `<form action>` réinitialiserait le champ après une erreur de validation.
  const handleSubmit = useFormActionSubmit(formAction)

  useSaveFeedback(state, {
    saved,
    onSaved: () => {
      // `gone` appelle aussi ce rappel : seul un succès rend un epic.
      if (state.ok) onSaved?.(state.savedId)
      onDone()
    },
    gone,
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone}>
      {(actions) => (
        <ItemFields
          main={
            <ItemTextField
              id={`${formId}-name`}
              name="name"
              aria-label="Nom de l'epic"
              placeholder="Nom de l'epic"
              defaultValue={defaultName}
              errors={state.errors.name}
            />
          }
          actions={actions}
        />
      )}
    </InlineForm>
  )
}
