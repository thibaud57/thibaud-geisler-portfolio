import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { ContractDocumentInput } from "@/lib/schemas/contract-document"

export type ContractDocumentFormMessage =
  | "company_not_found"
  | "contract_document_not_found"
  | "document_in_use"
  | RecordStaleMessage
  | "unknown_error"

export type ContractDocumentField = keyof ContractDocumentInput | "file"

export type ContractDocumentFormState = FormActionState<
  ContractDocumentInput,
  ContractDocumentFormMessage,
  ContractDocumentField
>

export const initialContractDocumentFormState: ContractDocumentFormState = INITIAL_FORM_STATE
