import { INITIAL_FORM_STATE, type FormActionState, type SettledFormState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { CompanyInput } from "@/lib/schemas/company"

export type CompanyFormMessage =
  | "slug_taken"
  | "siret_taken"
  | "company_in_use"
  | "company_not_found"
  | RecordStaleMessage
  | "unknown_error"

// Les outils du client voyagent à part des champs de la fiche : leurs erreurs se rendent sur leur champ.
export type CompanyFormField = keyof CompanyInput | "tools"

export type CompanyFormState = FormActionState<CompanyInput, CompanyFormMessage, CompanyFormField>

export type CompanyDeleteState = SettledFormState<CompanyFormState>

export const initialCompanyFormState: CompanyFormState = INITIAL_FORM_STATE
