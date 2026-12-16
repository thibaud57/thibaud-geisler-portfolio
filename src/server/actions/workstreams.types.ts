import { INITIAL_FORM_STATE, type DeleteState, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { WorkstreamInput } from "@/lib/schemas/workstream"

export type WorkstreamFormMessage =
  | "workstream_not_found"
  | "opportunity_not_found"
  | "opportunity_not_accepted"
  | RecordStaleMessage
  | "unknown_error"

export type WorkstreamFormState = FormActionState<WorkstreamInput, WorkstreamFormMessage>

export type WorkstreamStatusState = DeleteState<"workstream_not_found">

export type WorkstreamLinkRefusal =
  "workstream_not_found" | "self_link" | "link_other_mission" | "already_linked"

export type WorkstreamLinkState = DeleteState<WorkstreamLinkRefusal>

export const initialWorkstreamFormState: WorkstreamFormState = INITIAL_FORM_STATE
