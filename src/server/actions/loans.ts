"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  loanIdSchema,
  type LoanBalanceId,
  type LoanDocumentId,
  type LoanId,
  type LoanPhaseId,
} from "@/lib/ids"
import { MISSION_DOCUMENT_EXTENSIONS } from "@/lib/missions/document-files"
import {
  loanBalanceRefSchema,
  loanBalanceSchema,
  loanBalanceTargetSchema,
  loanDocumentFormSchema,
  loanDocumentRefSchema,
  loanFormSchema,
  loanPhaseRefSchema,
  loanPhaseSchema,
  loanPhaseTargetSchema,
  type LoanBalanceInput,
  type LoanDocumentFormInput,
  type LoanFormInput,
  type LoanPhaseInput,
} from "@/lib/schemas/loan"
import { stringField } from "@/lib/server-utils"
import {
  addLoanDocument,
  createLoan,
  deleteLoan,
  deleteLoanBalance,
  deleteLoanDocument,
  deleteLoanPhase,
  saveLoanBalance,
  saveLoanPhase,
  updateLoan,
  type LoanBalanceDeleteError,
  type LoanBalanceError,
  type LoanDocumentError,
  type LoanFormError,
  type LoanPhaseError,
} from "@/server/finances/loans"
import type { DomainResult, NotFound } from "@/server/result"

import { chosenFile, missionFileErrorText } from "./_support/mission-file"
import { withFormVersion } from "./_support/record-version"
import {
  type ActionEvents,
  changeFailure,
  deleteEntity,
  deleteResult,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  MISSING_COMPANY,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  LoanBalanceDeleteState,
  LoanBalanceFormMessage,
  LoanBalanceFormState,
  LoanBalanceFormValues,
  LoanDocumentFormMessage,
  LoanDocumentFormState,
  LoanFormMessage,
  LoanFormState,
  LoanFormValues,
  LoanPhaseFormMessage,
  LoanPhaseFormState,
  LoanPhaseFormValues,
} from "./loans.types"

const BALANCE_OUT_OF_RANGE = "La date doit se situer entre le début du prêt et aujourd'hui."

function collectLoanValues(formData: FormData): LoanFormValues {
  return {
    name: stringField(formData, "name"),
    kind: stringField(formData, "kind"),
    direction: stringField(formData, "direction"),
    companyId: stringField(formData, "companyId"),
    counterpartyName: stringField(formData, "counterpartyName"),
    capitalCents: stringField(formData, "capitalCents"),
    startedOn: stringField(formData, "startedOn"),
    balanceCents: stringField(formData, "balanceCents"),
    balanceOn: stringField(formData, "balanceOn"),
    paymentCents: stringField(formData, "paymentCents"),
    insuranceCents: stringField(formData, "insuranceCents"),
    rateBp: stringField(formData, "rateBp"),
    chargeDay: stringField(formData, "chargeDay"),
    notes: stringField(formData, "notes"),
  }
}

const loanFailure = domainFailure<LoanFormValues, LoanFormMessage>

function mapLoanError(error: LoanFormError, values: LoanFormValues): DomainFailure<LoanFormState> {
  switch (error.code) {
    case "not_found":
      return loanFailure(values, {}, "loan_not_found", true)
    case "company_not_found":
      return loanFailure(values, { companyId: [MISSING_COMPANY.text] }, MISSING_COMPANY.code)
    case "balance_out_of_range":
      return loanFailure(values, { balanceOn: [BALANCE_OUT_OF_RANGE] }, null)
    case "start_after_balance":
      return loanFailure(
        values,
        { startedOn: ["Un restant dû précède cette date de début."] },
        null,
      )
    case "stale":
      return loanFailure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

function saveLoan(
  actionName: string,
  events: ActionEvents,
  values: LoanFormValues,
  persist: (data: LoanFormInput) => Promise<DomainResult<{ id: LoanId }, LoanFormError>>,
): Promise<LoanFormState> {
  return saveEntity<LoanFormInput, LoanFormState, { id: LoanId }, LoanFormError>({
    actionName,
    events,
    schema: loanFormSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => ({ id: written.id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapLoanError(error, values),
    ...formStateHandlers<LoanFormValues>(values),
  })
}

export async function createLoanAction(
  _prevState: LoanFormState,
  formData: FormData,
): Promise<LoanFormState> {
  await getCurrentUser()

  return saveLoan(
    "createLoan",
    { success: "loan:created", failure: "loan:create_failed" },
    collectLoanValues(formData),
    (data) => createLoan(data),
  )
}

export async function updateLoanAction(
  _prevState: LoanFormState,
  formData: FormData,
): Promise<LoanFormState> {
  await getCurrentUser()

  const values = collectLoanValues(formData)
  const parsedId = parseIdOrNotFound(
    loanIdSchema,
    stringField(formData, "id"),
    () => mapLoanError({ code: "not_found" }, values),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const loanId = parsedId.id

  return saveLoan(
    "updateLoan",
    { success: "loan:updated", failure: "loan:update_failed" },
    values,
    withFormVersion(formData, (data: LoanFormInput, version) => updateLoan(loanId, data, version)),
  )
}

export async function deleteLoanAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, LoanId, NotFound>({
    actionName: "deleteLoan",
    events: { success: "loan:deleted", failure: "loan:delete_failed" },
    rawId: id,
    idSchema: loanIdSchema,
    successLogFields: (loanId) => ({ id: loanId }),
    run: (loanId) => deleteLoan(loanId),
    ...deleteResult(revalidateAdminPages),
  })
}

function collectPhaseValues(formData: FormData): LoanPhaseFormValues {
  return {
    nature: stringField(formData, "nature"),
    startsOn: stringField(formData, "startsOn"),
    endsOn: stringField(formData, "endsOn"),
    rateBp: stringField(formData, "rateBp"),
    paymentCents: stringField(formData, "paymentCents"),
    insuranceCents: stringField(formData, "insuranceCents"),
  }
}

const phaseFailure = domainFailure<LoanPhaseFormValues, LoanPhaseFormMessage>

function mapPhaseError(
  error: LoanPhaseError,
  values: LoanPhaseFormValues,
  notFound: LoanPhaseFormMessage,
): DomainFailure<LoanPhaseFormState> {
  switch (error.code) {
    case "not_found":
      return phaseFailure(values, {}, notFound, true)
    case "phase_overlap":
      return phaseFailure(values, { startsOn: ["Cette phase en chevauche une autre."] }, null)
    case "open_phase_not_last":
      return phaseFailure(
        values,
        { endsOn: ["Seule la dernière phase peut rester sans fin."] },
        null,
      )
    case "stale":
      return phaseFailure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

export async function saveLoanPhaseAction(
  rawLoanId: string,
  rawPhaseId: string | null,
  _prevState: LoanPhaseFormState,
  formData: FormData,
): Promise<LoanPhaseFormState> {
  await getCurrentUser()

  const values = collectPhaseValues(formData)
  const notFound = rawPhaseId === null ? "loan_not_found" : "phase_not_found"
  const parsedIds = parseIdOrNotFound(
    loanPhaseTargetSchema,
    { loanId: rawLoanId, phaseId: rawPhaseId },
    () => phaseFailure(values, {}, notFound, true),
    revalidateAdminPages,
  )
  if (!parsedIds.ok) return parsedIds.state
  const { loanId, phaseId } = parsedIds.id

  return saveEntity<LoanPhaseInput, LoanPhaseFormState, { id: LoanPhaseId }, LoanPhaseError>({
    actionName: "saveLoanPhase",
    events: { success: "loan:phase_saved", failure: "loan:phase_save_failed" },
    schema: loanPhaseSchema,
    input: values,
    persist: withFormVersion(formData, (data: LoanPhaseInput, version) =>
      saveLoanPhase(loanId, phaseId, data, version),
    ),
    successLogFields: (_data, written) => ({ id: written.id, loanId }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapPhaseError(error, values, notFound),
    ...formStateHandlers<LoanPhaseFormValues>(values),
  })
}

export async function deleteLoanPhaseAction(loanId: string, phaseId: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, { loanId: LoanId; phaseId: LoanPhaseId }, NotFound>({
    actionName: "deleteLoanPhase",
    events: { success: "loan:phase_deleted", failure: "loan:phase_delete_failed" },
    rawId: { loanId, phaseId },
    idSchema: loanPhaseRefSchema,
    successLogFields: (ids) => ({ id: ids.phaseId, loanId: ids.loanId }),
    run: (ids) => deleteLoanPhase(ids.loanId, ids.phaseId),
    ...deleteResult(revalidateAdminPages),
  })
}

function collectBalanceValues(formData: FormData): LoanBalanceFormValues {
  return {
    on: stringField(formData, "on"),
    balanceCents: stringField(formData, "balanceCents"),
  }
}

const balanceFailure = domainFailure<LoanBalanceFormValues, LoanBalanceFormMessage>

function mapBalanceError(
  error: LoanBalanceError,
  values: LoanBalanceFormValues,
  notFound: LoanBalanceFormMessage,
): DomainFailure<LoanBalanceFormState> {
  switch (error.code) {
    case "not_found":
      return balanceFailure(values, {}, notFound, true)
    case "balance_out_of_range":
      return balanceFailure(values, { on: [BALANCE_OUT_OF_RANGE] }, null)
    case "balance_date_taken":
      return balanceFailure(values, { on: ["Un restant dû existe déjà à cette date."] }, null)
    case "stale":
      return balanceFailure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

export async function saveLoanBalanceAction(
  rawLoanId: string,
  rawBalanceId: string | null,
  _prevState: LoanBalanceFormState,
  formData: FormData,
): Promise<LoanBalanceFormState> {
  await getCurrentUser()

  const values = collectBalanceValues(formData)
  const notFound = rawBalanceId === null ? "loan_not_found" : "balance_not_found"
  const parsedIds = parseIdOrNotFound(
    loanBalanceTargetSchema,
    { loanId: rawLoanId, balanceId: rawBalanceId },
    () => balanceFailure(values, {}, notFound, true),
    revalidateAdminPages,
  )
  if (!parsedIds.ok) return parsedIds.state
  const { loanId, balanceId } = parsedIds.id

  const persist = (data: LoanBalanceInput, version?: string) =>
    saveLoanBalance(loanId, balanceId, data, version)

  return saveEntity<
    LoanBalanceInput,
    LoanBalanceFormState,
    { id: LoanBalanceId },
    LoanBalanceError
  >({
    actionName: "saveLoanBalance",
    events: { success: "loan:balance_saved", failure: "loan:balance_save_failed" },
    schema: loanBalanceSchema,
    input: values,
    // Un ajout ne part d'aucune valeur lue : seule la modification envoie la version.
    persist: balanceId === null ? (data) => persist(data) : withFormVersion(formData, persist),
    successLogFields: (_data, written) => ({ id: written.id, loanId }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapBalanceError(error, values, notFound),
    ...formStateHandlers<LoanBalanceFormValues>(values),
  })
}

export async function deleteLoanBalanceAction(
  loanId: string,
  balanceId: string,
): Promise<LoanBalanceDeleteState> {
  await getCurrentUser()

  return deleteEntity<
    LoanBalanceDeleteState,
    { loanId: LoanId; balanceId: LoanBalanceId },
    LoanBalanceDeleteError
  >({
    actionName: "deleteLoanBalance",
    events: { success: "loan:balance_deleted", failure: "loan:balance_delete_failed" },
    rawId: { loanId, balanceId },
    idSchema: loanBalanceRefSchema,
    successLogFields: (ids) => ({ id: ids.balanceId, loanId: ids.loanId }),
    run: (ids) => deleteLoanBalance(ids.loanId, ids.balanceId),
    // Le seul refus restant est le dernier restant dû : la liste a pu changer depuis son affichage.
    refuse: (error) => changeFailure(error.code).state,
    ...deleteResult(revalidateAdminPages),
  })
}

const documentFailure = domainFailure<LoanDocumentFormInput, LoanDocumentFormMessage>

function mapDocumentError(error: LoanDocumentError): DomainFailure<LoanDocumentFormState> {
  switch (error.code) {
    case "not_found":
      return documentFailure(undefined, {}, "loan_not_found", true)
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return documentFailure(
        undefined,
        { file: [missionFileErrorText(error, MISSION_DOCUMENT_EXTENSIONS)] },
        null,
      )
    default:
      return assertNever(error)
  }
}

export async function addLoanDocumentAction(
  rawLoanId: string,
  _prevState: LoanDocumentFormState,
  formData: FormData,
): Promise<LoanDocumentFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    loanIdSchema,
    rawLoanId,
    () => mapDocumentError({ code: "not_found" }),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const loanId = parsedId.id

  return saveEntity<
    LoanDocumentFormInput,
    LoanDocumentFormState,
    { id: LoanDocumentId },
    LoanDocumentError
  >({
    actionName: "addLoanDocument",
    events: { success: "loan:document_added", failure: "loan:document_add_failed" },
    schema: loanDocumentFormSchema,
    input: { file: chosenFile(formData) },
    persist: ({ file }) => addLoanDocument(loanId, file),
    successLogFields: (_data, written) => ({ id: written.id, loanId }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: mapDocumentError,
    // Le fichier choisi reste dans le champ du navigateur : le formulaire ne réaffiche aucune saisie.
    ...formStateHandlers<LoanDocumentFormInput>(undefined),
  })
}

export async function deleteLoanDocumentAction(
  loanId: string,
  documentId: string,
): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, { loanId: LoanId; documentId: LoanDocumentId }, NotFound>({
    actionName: "deleteLoanDocument",
    events: { success: "loan:document_deleted", failure: "loan:document_delete_failed" },
    rawId: { loanId, documentId },
    idSchema: loanDocumentRefSchema,
    successLogFields: (ids) => ({ id: ids.documentId, loanId: ids.loanId }),
    run: (ids) => deleteLoanDocument(ids.loanId, ids.documentId),
    ...deleteResult(revalidateAdminPages),
  })
}
