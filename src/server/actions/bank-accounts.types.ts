import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { BankAccountInput } from "@/lib/schemas/bank-account"

export type BankAccountFormMessage =
  "bank_account_not_found" | "company_not_found" | RecordStaleMessage | "unknown_error"

export type BankAccountFormValues = Record<keyof BankAccountInput, string>

export type BankAccountFormState = FormActionState<BankAccountFormValues, BankAccountFormMessage>

export const initialBankAccountFormState: BankAccountFormState = INITIAL_FORM_STATE
