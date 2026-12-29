"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { bankAccountIdSchema, type BankAccountId } from "@/lib/ids"
import { bankAccountSchema, type BankAccountInput } from "@/lib/schemas/bank-account"
import { stringField } from "@/lib/server-utils"
import {
  createBankAccount,
  deleteBankAccount,
  updateBankAccount,
  type BankAccountWriteError,
} from "@/server/finances/bank-accounts"
import type { DomainResult, NotFound } from "@/server/result"

import { withFormVersion } from "./_support/record-version"
import {
  type ActionEvents,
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
  BankAccountFormMessage,
  BankAccountFormState,
  BankAccountFormValues,
} from "./bank-accounts.types"

function collectValues(formData: FormData): BankAccountFormValues {
  return {
    name: stringField(formData, "name"),
    companyId: stringField(formData, "companyId"),
    kind: stringField(formData, "kind"),
    balanceCents: stringField(formData, "balanceCents"),
    balanceOn: stringField(formData, "balanceOn"),
    notes: stringField(formData, "notes"),
  }
}

const failure = domainFailure<BankAccountFormValues, BankAccountFormMessage>

function mapDomainError(
  error: BankAccountWriteError,
  values: BankAccountFormValues,
): DomainFailure<BankAccountFormState> {
  switch (error.code) {
    case "not_found":
      return failure(values, {}, "bank_account_not_found", true)
    case "company_not_found":
      return failure(values, { companyId: [MISSING_COMPANY.text] }, MISSING_COMPANY.code)
    case "stale":
      return failure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

function saveBankAccount(
  actionName: string,
  events: ActionEvents,
  values: BankAccountFormValues,
  persist: (
    data: BankAccountInput,
  ) => Promise<DomainResult<{ id: BankAccountId }, BankAccountWriteError>>,
): Promise<BankAccountFormState> {
  return saveEntity<
    BankAccountInput,
    BankAccountFormState,
    { id: BankAccountId },
    BankAccountWriteError
  >({
    actionName,
    events,
    schema: bankAccountSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => ({ id: written.id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<BankAccountFormValues>(values),
  })
}

export async function createBankAccountAction(
  _prevState: BankAccountFormState,
  formData: FormData,
): Promise<BankAccountFormState> {
  await getCurrentUser()

  return saveBankAccount(
    "createBankAccount",
    { success: "bank_account:created", failure: "bank_account:create_failed" },
    collectValues(formData),
    createBankAccount,
  )
}

export async function updateBankAccountAction(
  _prevState: BankAccountFormState,
  formData: FormData,
): Promise<BankAccountFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsedId = parseIdOrNotFound(
    bankAccountIdSchema,
    stringField(formData, "id"),
    () => mapDomainError({ code: "not_found" }, values),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const accountId = parsedId.id

  return saveBankAccount(
    "updateBankAccount",
    { success: "bank_account:updated", failure: "bank_account:update_failed" },
    values,
    withFormVersion(formData, (data: BankAccountInput, version) =>
      updateBankAccount(accountId, data, version),
    ),
  )
}

export async function deleteBankAccountAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, BankAccountId, NotFound>({
    actionName: "deleteBankAccount",
    events: { success: "bank_account:deleted", failure: "bank_account:delete_failed" },
    rawId: id,
    idSchema: bankAccountIdSchema,
    successLogFields: (accountId) => ({ id: accountId }),
    run: deleteBankAccount,
    ...deleteResult(revalidateAdminPages),
  })
}
