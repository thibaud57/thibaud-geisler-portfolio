import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { AccountingRateInput } from "@/lib/schemas/accounting-rate"

export type AccountingRateFormMessage =
  "accounting_rate_not_found" | "publisher_not_found" | RecordStaleMessage | "unknown_error"

export type AccountingRateFormValues = Record<keyof AccountingRateInput, string>

export type AccountingRateFormState = FormActionState<
  AccountingRateFormValues,
  AccountingRateFormMessage
>

export const initialAccountingRateFormState: AccountingRateFormState = INITIAL_FORM_STATE
