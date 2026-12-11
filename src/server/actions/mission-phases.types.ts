import { INITIAL_FORM_STATE, type FormActionState } from "@/lib/form-state"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { ContractDocumentInput } from "@/lib/schemas/contract-document"
import type { PhaseFormInput } from "@/lib/schemas/mission-phase"

export type PhaseFormMessage =
  | "mission_phase_not_found"
  | "opportunity_not_found"
  | "opportunity_not_accepted"
  | RecordStaleMessage
  | "unknown_error"

// Les champs du `FormData` : ceux de la phase, ceux de la pièce (mêmes noms que `ContractDocumentFields`) et le bloc `document`.
export type PhaseFormValueKey =
  | keyof PhaseFormInput["phase"]
  | keyof ContractDocumentInput
  | "documentMode"
  | "documentId"
  | "documentVersion"

export type PhaseFormValues = Record<PhaseFormValueKey, string>

// `document` porte le refus de la pièce (autre cocontractant, disparue) et un bloc invalide.
export type PhaseFormField = PhaseFormValueKey | "document" | "file"

export type PhaseFormState = FormActionState<PhaseFormValues, PhaseFormMessage, PhaseFormField>

export const initialPhaseFormState: PhaseFormState = INITIAL_FORM_STATE
