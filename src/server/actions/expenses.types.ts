import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { ExpenseInput } from "@/lib/schemas/expense"

export type ExpenseFormMessage =
  "expense_not_found" | "company_not_found" | RecordStaleMessage | "unknown_error"

export type ExpenseFormValues = Record<keyof ExpenseInput, string>

export type ExpenseFormState = FormActionState<ExpenseFormValues, ExpenseFormMessage>

export const initialExpenseFormState: ExpenseFormState = INITIAL_FORM_STATE
