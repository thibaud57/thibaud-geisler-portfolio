import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { InvoiceCreateInput } from "@/lib/schemas/invoice"

export type InvoiceFormMessage =
  "invoice_not_found" | "opportunity_not_accepted" | RecordStaleMessage | "unknown_error"

// Champs du `FormData`, le CRA n'étant saisi qu'à la création.
export type InvoiceFormValueKey = keyof InvoiceCreateInput

export type InvoiceFormValues = Record<InvoiceFormValueKey, string>

export type InvoiceFormField = InvoiceFormValueKey | "file"

export type InvoiceFormState = FormActionState<
  InvoiceFormValues,
  InvoiceFormMessage,
  InvoiceFormField
>

export const initialInvoiceFormState: InvoiceFormState = INITIAL_FORM_STATE
