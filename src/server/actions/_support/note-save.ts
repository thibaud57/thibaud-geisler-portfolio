import "server-only"

import type { FormValues } from "@/lib/form-state"
import { noteInputSchema, type NoteInput } from "@/lib/schemas/workstream-items"
import { stringField } from "@/lib/server-utils"
import type { StaleError } from "@/lib/record-version"
import type { DomainResult } from "@/server/result"

import type { NoteFormMessage, NoteFormState } from "./note-form-state"
import { type ActionEvents, domainFailure, formStateHandlers, saveEntity } from "./shared"

export function collectNoteValues(formData: FormData): FormValues<NoteInput> {
  return { date: stringField(formData, "date"), text: stringField(formData, "text") }
}

interface SaveNoteOptions<TParentGone extends string, TValue, E extends { code: string }> {
  actionName: string
  events: ActionEvents
  formData: FormData
  persist: (data: NoteInput) => Promise<DomainResult<TValue, E>>
  successLogFields: (written: TValue) => Record<string, unknown>
  invalidateCaches: () => void
  // Le message rendu quand le domaine refuse : la cible (note ou porteur des notes) a disparu.
  messageOf: (error: Exclude<E, StaleError>) => NoteFormMessage<TParentGone>
}

// Le formulaire d'une note, commun aux notes d'un chantier et à celles d'un engagement.
export function saveNote<TParentGone extends string, TValue, E extends { code: string }>({
  formData,
  persist,
  successLogFields,
  messageOf,
  ...rest
}: SaveNoteOptions<TParentGone, TValue, E>): Promise<NoteFormState<TParentGone>> {
  const values = collectNoteValues(formData)

  return saveEntity<NoteInput, NoteFormState<TParentGone>, TValue, E>({
    ...rest,
    schema: noteInputSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => successLogFields(written),
    onDomainError: (error) =>
      domainFailure<NoteInput, NoteFormMessage<TParentGone>>(values, {}, messageOf(error), true),
    ...formStateHandlers(values),
  })
}
