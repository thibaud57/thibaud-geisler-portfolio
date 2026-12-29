"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { accountingRateIdSchema, type AccountingRateId } from "@/lib/ids"
import { accountingRateInputSchema, type AccountingRateInput } from "@/lib/schemas/accounting-rate"
import { stringField } from "@/lib/server-utils"
import {
  createAccountingRate,
  deleteAccountingRate,
  updateAccountingRate,
  type AccountingRateError,
} from "@/server/comptabilite/accounting-rates"
import type { DomainResult } from "@/server/result"

import { withFormVersion } from "./_support/record-version"
import {
  type ActionEvents,
  deleteEntity,
  deleteResult,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  AccountingRateFormMessage,
  AccountingRateFormState,
  AccountingRateFormValues,
} from "./accounting-rates.types"

function collectValues(formData: FormData): AccountingRateFormValues {
  return {
    validFrom: stringField(formData, "validFrom"),
    contributionRateBp: stringField(formData, "contributionRateBp"),
    // Une case décochée n'envoie rien.
    withAcre: stringField(formData, "withAcre", "false"),
    taxProvisionRateBp: stringField(formData, "taxProvisionRateBp"),
    microCeilingCents: stringField(formData, "microCeilingCents"),
  }
}

const failure = domainFailure<AccountingRateFormValues, AccountingRateFormMessage>

function mapDomainError(
  error: AccountingRateError,
  values: AccountingRateFormValues,
): DomainFailure<AccountingRateFormState> {
  switch (error.code) {
    case "not_found":
      return failure(values, {}, "accounting_rate_not_found", true)
    case "publisher_not_found":
      return failure(values, {}, "publisher_not_found")
    case "rate_date_taken":
      return failure(values, { validFrom: ["Un taux existe déjà à cette date d'effet"] }, null)
    case "stale":
      return failure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

function saveAccountingRate(
  actionName: string,
  events: ActionEvents,
  values: AccountingRateFormValues,
  persist: (
    data: AccountingRateInput,
  ) => Promise<DomainResult<{ id: AccountingRateId }, AccountingRateError>>,
): Promise<AccountingRateFormState> {
  return saveEntity<
    AccountingRateInput,
    AccountingRateFormState,
    { id: AccountingRateId },
    AccountingRateError
  >({
    actionName,
    events,
    schema: accountingRateInputSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => ({ id: written.id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<AccountingRateFormValues>(values),
  })
}

export async function createAccountingRateAction(
  _prevState: AccountingRateFormState,
  formData: FormData,
): Promise<AccountingRateFormState> {
  await getCurrentUser()

  return saveAccountingRate(
    "createAccountingRate",
    { success: "accounting_rate:created", failure: "accounting_rate:create_failed" },
    collectValues(formData),
    createAccountingRate,
  )
}

export async function updateAccountingRateAction(
  _prevState: AccountingRateFormState,
  formData: FormData,
): Promise<AccountingRateFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsedId = parseIdOrNotFound(
    accountingRateIdSchema,
    stringField(formData, "id"),
    () => mapDomainError({ code: "not_found" }, values),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const rateId = parsedId.id

  return saveAccountingRate(
    "updateAccountingRate",
    { success: "accounting_rate:updated", failure: "accounting_rate:update_failed" },
    values,
    withFormVersion(formData, (data: AccountingRateInput, version) =>
      updateAccountingRate(rateId, data, version),
    ),
  )
}

export async function deleteAccountingRateAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, AccountingRateId, { code: "not_found" }>({
    actionName: "deleteAccountingRate",
    events: { success: "accounting_rate:deleted", failure: "accounting_rate:delete_failed" },
    rawId: id,
    idSchema: accountingRateIdSchema,
    successLogFields: (rateId) => ({ id: rateId }),
    run: deleteAccountingRate,
    ...deleteResult(revalidateAdminPages),
  })
}
