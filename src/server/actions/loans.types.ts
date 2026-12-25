import { INITIAL_FORM_STATE, type DeleteState, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type {
  LoanBalanceInput,
  LoanDocumentFormInput,
  LoanFormInput,
  LoanPhaseInput,
} from "@/lib/schemas/loan"

export type LoanFormMessage =
  "loan_not_found" | "company_not_found" | RecordStaleMessage | "unknown_error"

export type LoanFormValues = Record<keyof LoanFormInput, string>

export type LoanFormState = FormActionState<LoanFormValues, LoanFormMessage>

export const initialLoanFormState: LoanFormState = INITIAL_FORM_STATE

// `loan_not_found` à l'ajout, la phase visée à la modification : le domaine ne les distingue pas.
export type LoanPhaseFormMessage =
  "loan_not_found" | "phase_not_found" | RecordStaleMessage | "unknown_error"

export type LoanPhaseFormValues = Record<keyof LoanPhaseInput, string>

export type LoanPhaseFormState = FormActionState<LoanPhaseFormValues, LoanPhaseFormMessage>

export const initialLoanPhaseFormState: LoanPhaseFormState = INITIAL_FORM_STATE

export type LoanBalanceFormMessage =
  "loan_not_found" | "balance_not_found" | RecordStaleMessage | "unknown_error"

export type LoanBalanceFormValues = Record<keyof LoanBalanceInput, string>

export type LoanBalanceFormState = FormActionState<LoanBalanceFormValues, LoanBalanceFormMessage>

export const initialLoanBalanceFormState: LoanBalanceFormState = INITIAL_FORM_STATE

export type LoanDocumentFormMessage = "loan_not_found" | RecordStaleMessage | "unknown_error"

export type LoanDocumentFormState = FormActionState<LoanDocumentFormInput, LoanDocumentFormMessage>

export const initialLoanDocumentFormState: LoanDocumentFormState = INITIAL_FORM_STATE

export type LoanBalanceDeleteState = DeleteState<"last_balance">

export const LAST_BALANCE_MESSAGE = "Un prêt garde au moins un restant dû."
