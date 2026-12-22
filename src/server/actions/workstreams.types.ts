import { INITIAL_FORM_STATE, type DeleteState, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { WorkstreamFormInput } from "@/lib/schemas/workstream"

export type WorkstreamFormMessage =
  | "workstream_not_found"
  | "opportunity_not_found"
  | "opportunity_not_accepted"
  | RecordStaleMessage
  | "unknown_error"

export type WorkstreamFormState = FormActionState<WorkstreamFormInput, WorkstreamFormMessage>

export type WorkstreamStatusState = DeleteState<"workstream_not_found">

export const initialWorkstreamFormState: WorkstreamFormState = INITIAL_FORM_STATE
