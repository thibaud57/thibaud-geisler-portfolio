import { INITIAL_FORM_STATE, type DeleteState, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type {
  DeliverableInput,
  OpenPointInput,
  OpenPointResolution,
  TaskInput,
} from "@/lib/schemas/workstream-items"

import type { NoteFormMessage, NoteFormState } from "./_support/note-form-state"

type ItemFormMessage<TNotFound extends string> =
  "workstream_not_found" | TNotFound | RecordStaleMessage | "unknown_error"

export type TaskFormMessage = ItemFormMessage<"task_not_found">
export type DeliverableFormMessage = ItemFormMessage<"deliverable_not_found">
export type OpenPointFormMessage = ItemFormMessage<"open_point_not_found">
export type WorkstreamNoteFormMessage = NoteFormMessage<"workstream_not_found">

export type TaskFormState = FormActionState<TaskInput, TaskFormMessage>

// Le formulaire pose l'emplacement en trois champs : `location` porte le genre (`none`, `url`, `reference`), `url` et `reference` leur saisie.
export type DeliverableFormFields = DeliverableInput & { url: string; reference: string }

export type DeliverableFormState = FormActionState<DeliverableFormFields, DeliverableFormMessage>

export type OpenPointFormState = FormActionState<OpenPointInput, OpenPointFormMessage>

export type OpenPointResolutionFormState = FormActionState<
  OpenPointResolution,
  OpenPointFormMessage
>

export type WorkstreamNoteFormState = NoteFormState<"workstream_not_found">

export type TaskChangeState = DeleteState<"task_not_found">
export type DeliverableChangeState = DeleteState<"deliverable_not_found">
export type OpenPointChangeState = DeleteState<"open_point_not_found">

export const initialTaskFormState: TaskFormState = INITIAL_FORM_STATE
export const initialDeliverableFormState: DeliverableFormState = INITIAL_FORM_STATE
export const initialOpenPointFormState: OpenPointFormState = INITIAL_FORM_STATE
export const initialOpenPointResolutionFormState: OpenPointResolutionFormState = INITIAL_FORM_STATE
export const initialNoteFormState: WorkstreamNoteFormState = INITIAL_FORM_STATE
