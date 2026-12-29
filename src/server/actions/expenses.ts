"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { expenseIdSchema, type ExpenseId } from "@/lib/ids"
import { expenseSchema, type ExpenseInput } from "@/lib/schemas/expense"
import { stringField } from "@/lib/server-utils"
import {
  createExpense,
  deleteExpense,
  updateExpense,
  type ExpenseWriteError,
} from "@/server/finances/expenses"
import type { DomainResult } from "@/server/result"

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
import type { ExpenseFormMessage, ExpenseFormState, ExpenseFormValues } from "./expenses.types"

function collectValues(formData: FormData): ExpenseFormValues {
  return {
    name: stringField(formData, "name"),
    companyId: stringField(formData, "companyId"),
    usage: stringField(formData, "usage"),
    category: stringField(formData, "category"),
    frequency: stringField(formData, "frequency"),
    amountCents: stringField(formData, "amountCents"),
    firstChargeOn: stringField(formData, "firstChargeOn"),
    endsOn: stringField(formData, "endsOn"),
    notes: stringField(formData, "notes"),
  }
}

const failure = domainFailure<ExpenseFormValues, ExpenseFormMessage>

function mapDomainError(
  error: ExpenseWriteError,
  values: ExpenseFormValues,
): DomainFailure<ExpenseFormState> {
  switch (error.code) {
    case "not_found":
      return failure(values, {}, "expense_not_found", true)
    case "company_not_found":
      return failure(values, { companyId: [MISSING_COMPANY.text] }, MISSING_COMPANY.code)
    case "usage_has_purchases":
      return failure(values, { usage: ["Détachez d'abord les achats liés à cette dépense."] }, null)
    case "stale":
      return failure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

function saveExpense(
  actionName: string,
  events: ActionEvents,
  values: ExpenseFormValues,
  persist: (data: ExpenseInput) => Promise<DomainResult<{ id: ExpenseId }, ExpenseWriteError>>,
): Promise<ExpenseFormState> {
  return saveEntity<ExpenseInput, ExpenseFormState, { id: ExpenseId }, ExpenseWriteError>({
    actionName,
    events,
    schema: expenseSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => ({ id: written.id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<ExpenseFormValues>(values),
  })
}

export async function createExpenseAction(
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  await getCurrentUser()

  return saveExpense(
    "createExpense",
    { success: "expense:created", failure: "expense:create_failed" },
    collectValues(formData),
    createExpense,
  )
}

export async function updateExpenseAction(
  _prevState: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsedId = parseIdOrNotFound(
    expenseIdSchema,
    stringField(formData, "id"),
    () => mapDomainError({ code: "not_found" }, values),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const expenseId = parsedId.id

  return saveExpense(
    "updateExpense",
    { success: "expense:updated", failure: "expense:update_failed" },
    values,
    withFormVersion(formData, (data: ExpenseInput, version) =>
      updateExpense(expenseId, data, version),
    ),
  )
}

export async function deleteExpenseAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, ExpenseId, { code: "not_found" }>({
    actionName: "deleteExpense",
    events: { success: "expense:deleted", failure: "expense:delete_failed" },
    rawId: id,
    idSchema: expenseIdSchema,
    successLogFields: (expenseId) => ({ id: expenseId }),
    run: deleteExpense,
    ...deleteResult(revalidateAdminPages),
  })
}
