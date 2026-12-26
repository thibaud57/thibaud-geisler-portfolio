import {
  INITIAL_FORM_STATE,
  type FormActionState,
  type FormFailure,
  type FormSuccess,
} from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { CompanyInput } from "@/lib/schemas/company"
import type { CompanyDeletionFacts } from "@/server/queries/companies"

export type CompanyFormMessage =
  "slug_taken" | "siret_taken" | "company_not_found" | RecordStaleMessage | "unknown_error"

// Les outils du client voyagent à part des champs de la fiche : leurs erreurs se rendent sur leur champ.
export type CompanyFormField = keyof CompanyInput | "tools"

export type CompanyFormState = FormActionState<CompanyInput, CompanyFormMessage, CompanyFormField>

// Le refus porte les causes que l'écran nomme : l'état seul ne dirait pas laquelle retient l'entreprise.
export interface CompanyInUseState extends FormFailure<CompanyInput, "company_in_use"> {
  readonly message: "company_in_use"
  readonly opportunities: CompanyDeletionFacts["opportunities"]
  readonly projects: CompanyDeletionFacts["projects"]
  readonly contractDocuments: CompanyDeletionFacts["contractDocuments"]
  readonly phases: CompanyDeletionFacts["phases"]
  readonly invoices: CompanyDeletionFacts["invoices"]
  readonly expenses: CompanyDeletionFacts["expenses"]
  readonly loans: CompanyDeletionFacts["loans"]
  readonly placements: CompanyDeletionFacts["placements"]
  readonly bankAccounts: CompanyDeletionFacts["bankAccounts"]
}

export type CompanyDeleteState =
  | FormSuccess<keyof CompanyInput>
  | FormFailure<CompanyInput, "company_is_owner" | "unknown_error">
  | CompanyInUseState

export const initialCompanyFormState: CompanyFormState = INITIAL_FORM_STATE
