import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { ActivityReportDocumentFormInput } from "@/lib/schemas/activity-report-document"
import type { ActivityReportFormInput } from "@/lib/schemas/activity-report"

export type ActivityReportFormMessage =
  "activity_report_not_found" | "opportunity_not_accepted" | RecordStaleMessage | "unknown_error"

export type ActivityReportFormState = FormActionState<
  ActivityReportFormInput,
  ActivityReportFormMessage
>

export type ActivityReportDocumentFormMessage =
  | "activity_report_not_found"
  | "activity_report_document_not_found"
  | "tool_not_expected"
  | RecordStaleMessage
  | "unknown_error"

export type ActivityReportDocumentFormState = FormActionState<
  ActivityReportDocumentFormInput,
  ActivityReportDocumentFormMessage
>

export const initialActivityReportFormState: ActivityReportFormState = INITIAL_FORM_STATE

export const initialActivityReportDocumentFormState: ActivityReportDocumentFormState =
  INITIAL_FORM_STATE
