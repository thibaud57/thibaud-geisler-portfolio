"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { purchaseIdSchema, type PurchaseId } from "@/lib/ids"
import { PAID_IN_FUTURE_MESSAGE } from "@/lib/schemas/fields"
import {
  purchaseCreateSchema,
  purchaseUpdateSchema,
  VAT_REQUIRED_MESSAGE,
  VAT_TOO_HIGH_MESSAGE,
  type PurchaseCreateInput,
  type PurchaseUpdateInput,
} from "@/lib/schemas/purchase"
import { stringField } from "@/lib/server-utils"
import {
  createPurchase,
  deletePurchase,
  updatePurchase,
  type PurchaseWriteError,
} from "@/server/comptabilite/purchases"
import type { MissionFileError } from "@/server/missions/storage"

import { chosenFile, missionFileErrorText } from "./_support/mission-file"
import { withFormVersion } from "./_support/record-version"
import {
  deleteEntity,
  deleteResult,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  PurchaseFormField,
  PurchaseFormMessage,
  PurchaseFormState,
  PurchaseFormValues,
} from "./purchases.types"

// Tous les champs partent toujours : un champ vide efface.
function collectValues(formData: FormData): PurchaseFormValues {
  return {
    label: stringField(formData, "label"),
    supplier: stringField(formData, "supplier"),
    invoiceNumber: stringField(formData, "invoiceNumber"),
    expenseId: stringField(formData, "expenseId"),
    category: stringField(formData, "category"),
    vatKind: stringField(formData, "vatKind"),
    htCents: stringField(formData, "htCents"),
    vatCents: stringField(formData, "vatCents"),
    professionalShare: stringField(formData, "professionalShare"),
    issuedOn: stringField(formData, "issuedOn"),
    paidOn: stringField(formData, "paidOn"),
    notes: stringField(formData, "notes"),
  }
}

const failure = domainFailure<PurchaseFormValues, PurchaseFormMessage, PurchaseFormField>

function mapDomainError(
  error: PurchaseWriteError | MissionFileError,
  values: PurchaseFormValues,
): DomainFailure<PurchaseFormState> {
  const onField = (field: PurchaseFormField, text: string) =>
    failure(values, { [field]: [text] }, null)

  switch (error.code) {
    case "not_found":
      return failure(values, {}, "purchase_not_found", true)
    case "invoice_taken":
      return onField("invoiceNumber", "Cette facture est déjà enregistrée pour ce fournisseur")
    case "vat_required":
      return onField("vatCents", VAT_REQUIRED_MESSAGE)
    case "vat_not_allowed":
      return onField("vatCents", "Seule une TVA facturée porte un montant")
    case "vat_too_high":
      return onField("vatCents", VAT_TOO_HIGH_MESSAGE)
    case "paid_in_future":
      return onField("paidOn", PAID_IN_FUTURE_MESSAGE)
    case "expense_not_found":
      return failure(values, { expenseId: ["Ligne du budget introuvable."] }, null, true)
    case "expense_not_professional":
      return onField("expenseId", "Choisissez une ligne du budget professionnelle")
    case "stale":
      return failure(values, {}, "record_stale")
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return onField("file", missionFileErrorText(error))
    default:
      return assertNever(error)
  }
}

export async function createPurchaseAction(
  _prevState: PurchaseFormState,
  formData: FormData,
): Promise<PurchaseFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const file = chosenFile(formData)

  return saveEntity<
    PurchaseCreateInput,
    PurchaseFormState,
    { id: PurchaseId },
    PurchaseWriteError | MissionFileError
  >({
    actionName: "createPurchase",
    events: { success: "purchase:created", failure: "purchase:create_failed" },
    schema: purchaseCreateSchema,
    input: values,
    persist: (data) => createPurchase(data, file, new Date()),
    successLogFields: (_data, written) => ({ id: written.id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<PurchaseFormValues>(values),
  })
}

export async function updatePurchaseAction(
  _prevState: PurchaseFormState,
  formData: FormData,
): Promise<PurchaseFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsedId = parseIdOrNotFound(
    purchaseIdSchema,
    stringField(formData, "id"),
    () => mapDomainError({ code: "not_found" }, values),
    revalidateAdminPages,
  )
  if (!parsedId.ok) return parsedId.state
  const purchaseId = parsedId.id
  const file = chosenFile(formData)

  return saveEntity<
    PurchaseUpdateInput,
    PurchaseFormState,
    { id: PurchaseId; file: { fileKey: string } | null },
    PurchaseWriteError | MissionFileError
  >({
    actionName: "updatePurchase",
    events: { success: "purchase:updated", failure: "purchase:update_failed" },
    schema: purchaseUpdateSchema,
    input: values,
    persist: withFormVersion(formData, (data: PurchaseUpdateInput, version) =>
      updatePurchase(purchaseId, data, file, new Date(), version),
    ),
    successLogFields: (_data, written) => ({
      id: written.id,
      ...(written.file && { key: written.file.fileKey }),
    }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<PurchaseFormValues>(values),
  })
}

export async function deletePurchaseAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, PurchaseId, { code: "not_found" }>({
    actionName: "deletePurchase",
    events: { success: "purchase:deleted", failure: "purchase:delete_failed" },
    rawId: id,
    idSchema: purchaseIdSchema,
    successLogFields: (purchaseId) => ({ id: purchaseId }),
    run: deletePurchase,
    ...deleteResult(revalidateAdminPages),
  })
}
