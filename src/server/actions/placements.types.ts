import { INITIAL_FORM_STATE, type DeleteState, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { PlacementInput, StatementInput } from "@/lib/schemas/placement"

export type PlacementFormMessage =
  "placement_not_found" | "company_not_found" | RecordStaleMessage | "unknown_error"

export type PlacementFormValues = Record<keyof PlacementInput, string>

export type PlacementFormState = FormActionState<PlacementFormValues, PlacementFormMessage>

export const initialPlacementFormState: PlacementFormState = INITIAL_FORM_STATE

// `placement_not_found` à l'ajout, le relevé visé à la modification : le domaine ne les distingue pas.
export type StatementFormMessage =
  "placement_not_found" | "statement_not_found" | RecordStaleMessage | "unknown_error"

export type StatementFormValues = Record<keyof StatementInput, string>

export type StatementFormField = keyof StatementInput | "file"

export type StatementFormState = FormActionState<
  StatementFormValues,
  StatementFormMessage,
  StatementFormField
>

export const initialStatementFormState: StatementFormState = INITIAL_FORM_STATE

export type StatementDeleteState = DeleteState<"last_statement">

export const STATEMENT_DENIALS = {
  last_statement: "Un placement garde au moins un relevé.",
} as const
