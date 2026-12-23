import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { VatDeclarationInput } from "@/lib/schemas/vat-declaration"

export type DeclarationFormMessage = "period_not_found" | RecordStaleMessage | "unknown_error"

// La déclaration URSSAF n'a que les champs communs : les deux montants y restent vides.
type DeclarationFormValueKey = keyof VatDeclarationInput

export type DeclarationFormValues = Record<DeclarationFormValueKey, string>

export type DeclarationFormField = DeclarationFormValueKey | "file"

export type DeclarationFormState = FormActionState<
  DeclarationFormValues,
  DeclarationFormMessage,
  DeclarationFormField
>

export const initialDeclarationFormState: DeclarationFormState = INITIAL_FORM_STATE
