"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { PLACEMENT_REPORT_EXTENSIONS } from "@/lib/finances/placement-files"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  placementIdSchema,
  placementStatementIdSchema,
  type PlacementId,
  type PlacementStatementId,
} from "@/lib/ids"
import {
  PAYMENT_DAY_MISSING_MESSAGE,
  placementSchema,
  STATEMENT_IN_FUTURE_MESSAGE,
  statementRefSchema,
  statementSchema,
  TARGET_SHARE_ISSUE_MESSAGES,
  type PlacementInput,
  type StatementInput,
} from "@/lib/schemas/placement"
import { stringField } from "@/lib/server-utils"
import {
  createPlacement,
  deletePlacement,
  deleteStatement,
  saveStatement,
  updatePlacement,
  type PlacementFormError,
  type SavedStatement,
  type StatementDeleteError,
  type StatementError,
} from "@/server/finances/placements"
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
  PlacementFormMessage,
  PlacementFormState,
  PlacementFormValues,
  StatementDeleteState,
  StatementFormField,
  StatementFormMessage,
  StatementFormState,
  StatementFormValues,
} from "./placements.types"

function collectPlacementValues(formData: FormData): PlacementFormValues {
  return {
    name: stringField(formData, "name"),
    companyId: stringField(formData, "companyId"),
    category: stringField(formData, "category"),
    vehicle: stringField(formData, "vehicle"),
    monthlyPaymentCents: stringField(formData, "monthlyPaymentCents"),
    paymentDay: stringField(formData, "paymentDay"),
    targetShare: stringField(formData, "targetShare"),
    status: stringField(formData, "status"),
    notes: stringField(formData, "notes"),
  }
}

const placementFailure = domainFailure<PlacementFormValues, PlacementFormMessage>

function mapPlacementError(
  error: PlacementFormError,
  values: PlacementFormValues,
): DomainFailure<PlacementFormState> {
  switch (error.code) {
    case "not_found":
      return placementFailure(values, {}, "placement_not_found", true)
    case "company_not_found":
      return placementFailure(values, { companyId: [MISSING_COMPANY.text] }, MISSING_COMPANY.code)
    case "payment_day_missing":
      return placementFailure(values, { paymentDay: [PAYMENT_DAY_MISSING_MESSAGE] }, null)
    case "target_missing":
    case "target_not_allowed":
      return placementFailure(
        values,
        { targetShare: [TARGET_SHARE_ISSUE_MESSAGES[error.code]] },
        null,
      )
    case "stale":
      return placementFailure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

function savePlacement(
  actionName: string,
  events: ActionEvents,
  values: PlacementFormValues,
  persist: (data: PlacementInput) => Promise<DomainResult<{ id: PlacementId }, PlacementFormError>>,
): Promise<PlacementFormState> {
  return saveEntity<PlacementInput, PlacementFormState, { id: PlacementId }, PlacementFormError>({
    actionName,
    events,
    schema: placementSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => ({ id: written.id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapPlacementError(error, values),
    ...formStateHandlers<PlacementFormValues>(values),
  })
}

export async function createPlacementAction(
  _prevState: PlacementFormState,
  formData: FormData,
): Promise<PlacementFormState> {
  await getCurrentUser()

  return savePlacement(
    "createPlacement",
    { success: "placement:created", failure: "placement:create_failed" },
    collectPlacementValues(formData),
    createPlacement,
  )
}

export async function updatePlacementAction(
  _prevState: PlacementFormState,
  formData: FormData,
): Promise<PlacementFormState> {
  await getCurrentUser()

  const values = collectPlacementValues(formData)
  const parsedId = parseIdOrNotFound(
    placementIdSchema,
    stringField(formData, "id"),
    () => mapPlacementError({ code: "not_found" }, values),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const placementId = parsedId.id

  return savePlacement(
    "updatePlacement",
    { success: "placement:updated", failure: "placement:update_failed" },
    values,
    withFormVersion(formData, (data: PlacementInput, version) =>
      updatePlacement(placementId, data, version),
    ),
  )
}

export async function deletePlacementAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, PlacementId, NotFound>({
    actionName: "deletePlacement",
    events: { success: "placement:deleted", failure: "placement:delete_failed" },
    rawId: id,
    idSchema: placementIdSchema,
    successLogFields: (placementId) => ({ id: placementId }),
    run: (placementId) => deletePlacement(placementId),
    ...deleteResult(revalidateAdminPages),
  })
}

function collectStatementValues(formData: FormData): StatementFormValues {
  return {
    placementId: stringField(formData, "placementId"),
    valueCents: stringField(formData, "valueCents"),
    on: stringField(formData, "on"),
    paidInCents: stringField(formData, "paidInCents"),
  }
}

const statementFailure = domainFailure<
  StatementFormValues,
  StatementFormMessage,
  StatementFormField
>

function mapStatementError(
  error: StatementError,
  values: StatementFormValues,
  notFound: StatementFormMessage,
): DomainFailure<StatementFormState> {
  const onField = (field: StatementFormField, text: string) =>
    statementFailure(values, { [field]: [text] }, null)

  switch (error.code) {
    case "not_found":
      return statementFailure(values, {}, notFound, true)
    case "statement_in_future":
      return onField("on", STATEMENT_IN_FUTURE_MESSAGE)
    case "statement_date_taken":
      return onField("on", "Un relevé existe déjà à cette date : modifiez-le.")
    case "paid_in_on_first":
      return onField("paidInCents", "Le premier relevé d'un placement n'a pas de versé.")
    case "stale":
      return statementFailure(values, {}, "record_stale")
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return onField("file", missionFileErrorText(error, PLACEMENT_REPORT_EXTENSIONS))
    default:
      return assertNever(error)
  }
}

export async function saveStatementAction(
  rawStatementId: string | null,
  _prevState: StatementFormState,
  formData: FormData,
): Promise<StatementFormState> {
  await getCurrentUser()

  const values = collectStatementValues(formData)
  const notFound = rawStatementId === null ? "placement_not_found" : "statement_not_found"
  const parsedId = parseIdOrNotFound(
    placementStatementIdSchema.nullable(),
    rawStatementId,
    () => statementFailure(values, {}, notFound, true),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const statementId: PlacementStatementId | null = parsedId.id
  const file = chosenFile(formData)

  return saveEntity<StatementInput, StatementFormState, SavedStatement, StatementError>({
    actionName: "saveStatement",
    events: { success: "placement:statement_saved", failure: "placement:statement_save_failed" },
    schema: statementSchema,
    input: values,
    persist: withFormVersion(formData, (data: StatementInput, version) =>
      saveStatement(statementId, data, file, version),
    ),
    successLogFields: (_data, written) => ({
      id: written.id,
      ...(written.fileKey && { key: written.fileKey }),
    }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapStatementError(error, values, notFound),
    ...formStateHandlers<StatementFormValues>(values),
  })
}

export async function deleteStatementAction(
  placementId: string,
  statementId: string,
): Promise<StatementDeleteState> {
  await getCurrentUser()

  return deleteEntity<
    StatementDeleteState,
    { placementId: PlacementId; statementId: PlacementStatementId },
    StatementDeleteError
  >({
    actionName: "deleteStatement",
    events: {
      success: "placement:statement_deleted",
      failure: "placement:statement_delete_failed",
    },
    rawId: { placementId, statementId },
    idSchema: statementRefSchema,
    successLogFields: (ids) => ({ id: ids.statementId, placementId: ids.placementId }),
    run: (ids) => deleteStatement(ids.placementId, ids.statementId),
    // Le seul refus restant est le dernier relevé : la liste a pu changer depuis son affichage.
    refuse: (error) => changeFailure(error.code).state,
    ...deleteResult(revalidateAdminPages),
  })
}
