import { INITIAL_FORM_STATE, type DeleteState, type FormActionState } from "@/lib/form-state"
import type { WorkstreamEpicId } from "@/lib/ids"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { EpicInput, OpenPointUpdateInput, TaskInput } from "@/lib/schemas/workstream-items"

import type { NoteFormMessage, NoteFormState } from "./_support/note-form-state"

type ItemFormMessage<TNotFound extends string> =
  "workstream_not_found" | TNotFound | RecordStaleMessage | "unknown_error"

export type EpicFormMessage = ItemFormMessage<"epic_not_found">
export type TaskFormMessage = ItemFormMessage<"task_not_found" | "epic_not_found">
export type OpenPointFormMessage = ItemFormMessage<"open_point_not_found">
export type WorkstreamNoteFormMessage = NoteFormMessage<"workstream_not_found">

export type TaskFormState = FormActionState<TaskInput, TaskFormMessage>

export type EpicFormState = FormActionState<
  EpicInput,
  EpicFormMessage,
  keyof EpicInput,
  { savedId: WorkstreamEpicId }
>

export type OpenPointFormState = FormActionState<OpenPointUpdateInput, OpenPointFormMessage>

export type WorkstreamNoteFormState = NoteFormState<"workstream_not_found">

export type TaskChangeState = DeleteState<"task_not_found">
export type OpenPointChangeState = DeleteState<"open_point_not_found">

export const initialTaskFormState: TaskFormState = INITIAL_FORM_STATE
export const initialEpicFormState: EpicFormState = INITIAL_FORM_STATE
export const initialOpenPointFormState: OpenPointFormState = INITIAL_FORM_STATE
export const initialNoteFormState: WorkstreamNoteFormState = INITIAL_FORM_STATE
