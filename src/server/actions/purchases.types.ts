import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { PurchaseCreateInput } from "@/lib/schemas/purchase"

export type PurchaseFormMessage = "purchase_not_found" | RecordStaleMessage | "unknown_error"

export type PurchaseFormValueKey = keyof PurchaseCreateInput

export type PurchaseFormValues = Record<PurchaseFormValueKey, string>

export type PurchaseFormField = PurchaseFormValueKey | "file"

export type PurchaseFormState = FormActionState<
  PurchaseFormValues,
  PurchaseFormMessage,
  PurchaseFormField
>

export const initialPurchaseFormState: PurchaseFormState = INITIAL_FORM_STATE
