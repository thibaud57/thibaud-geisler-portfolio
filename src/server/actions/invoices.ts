"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { invalidateAccountingCaches } from "@/lib/comptabilite/revalidate"
import { INVOICE_FILE_EXTENSIONS } from "@/lib/comptabilite/invoice-files"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { invoiceIdSchema, type InvoiceId } from "@/lib/ids"
import {
  invoiceCreateSchema,
  invoiceUpdateSchema,
  PAID_BEFORE_ISSUE_MESSAGE,
  VAT_BASE_WITHOUT_RATE_MESSAGE,
  type InvoiceCreateInput,
  type InvoiceUpdateInput,
} from "@/lib/schemas/invoice"
import { stringField } from "@/lib/server-utils"
import {
  createInvoice,
  deleteInvoice,
  updateInvoice,
  type InvoiceWriteError,
} from "@/server/comptabilite/invoices"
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
  InvoiceFormField,
  InvoiceFormMessage,
  InvoiceFormState,
  InvoiceFormValues,
} from "./invoices.types"

// Tous les champs partent toujours : un champ vide efface ou vaut « aucun ».
function collectValues(formData: FormData): InvoiceFormValues {
  return {
    activityReportId: stringField(formData, "activityReportId"),
    number: stringField(formData, "number"),
    issuedOn: stringField(formData, "issuedOn"),
    paidOn: stringField(formData, "paidOn"),
    unit: stringField(formData, "unit"),
    quantity: stringField(formData, "quantity"),
    dailyRate: stringField(formData, "dailyRate"),
    vatRateBp: stringField(formData, "vatRateBp"),
    vatBaseCents: stringField(formData, "vatBaseCents"),
    notes: stringField(formData, "notes"),
  }
}

const failure = domainFailure<InvoiceFormValues, InvoiceFormMessage, InvoiceFormField>

function mapDomainError(
  error: InvoiceWriteError | MissionFileError,
  values: InvoiceFormValues,
): DomainFailure<InvoiceFormState> {
  const onField = (field: InvoiceFormField, text: string, invalidate = false) =>
    failure(values, { [field]: [text] }, null, invalidate)

  switch (error.code) {
    case "not_found":
      return failure(values, {}, "invoice_not_found", true)
    case "report_not_found":
      return onField("activityReportId", "Ce CRA n'existe plus, rechargez la page", true)
    case "opportunity_not_accepted":
      return failure(values, {}, "opportunity_not_accepted")
    case "invoice_exists":
      return onField("activityReportId", "Une facture existe déjà pour ce mois de la mission")
    case "number_taken":
      return onField("number", "Ce numéro est déjà utilisé")
    case "number_invalid":
      return onField("number", "Format attendu : FAAAAMM-rang, par exemple F202601-1")
    case "number_month_mismatch":
      return onField("number", "Le numéro doit porter le mois d'émission")
    case "quantity_required":
      return onField("quantity", "Saisissez la quantité dans cette unité")
    case "vat_base_without_rate":
      return onField("vatBaseCents", VAT_BASE_WITHOUT_RATE_MESSAGE)
    case "vat_base_exceeds_total":
      return onField("vatBaseCents", "La base soumise ne peut pas dépasser le total HT")
    case "issued_before_month":
      return onField("issuedOn", "L'émission ne peut pas précéder le mois facturé")
    case "paid_before_issue":
      return onField("paidOn", PAID_BEFORE_ISSUE_MESSAGE)
    case "paid_in_future":
      return onField(
        "paidOn",
        "Le paiement ne peut pas être futur : saisissez sa date réelle ou videz le champ",
      )
    case "stale":
      return failure(values, {}, "record_stale")
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return onField("file", missionFileErrorText(error, INVOICE_FILE_EXTENSIONS))
    default:
      return assertNever(error)
  }
}

export async function createInvoiceAction(
  _prevState: InvoiceFormState,
  formData: FormData,
): Promise<InvoiceFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const file = chosenFile(formData)

  return saveEntity<
    InvoiceCreateInput,
    InvoiceFormState,
    { id: InvoiceId },
    InvoiceWriteError | MissionFileError
  >({
    actionName: "createInvoice",
    events: { success: "invoice:created", failure: "invoice:create_failed" },
    schema: invoiceCreateSchema,
    input: values,
    persist: (data) => createInvoice(data, file, new Date()),
    successLogFields: (_data, written) => ({ id: written.id, ...(file && { size: file.size }) }),
    invalidateCaches: invalidateAccountingCaches,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<InvoiceFormValues>(values),
  })
}

export async function updateInvoiceAction(
  _prevState: InvoiceFormState,
  formData: FormData,
): Promise<InvoiceFormState> {
  await getCurrentUser()

  const values = collectValues(formData)
  const parsedId = parseIdOrNotFound(
    invoiceIdSchema,
    stringField(formData, "id"),
    () => mapDomainError({ code: "not_found" }, values),
    invalidateAccountingCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const invoiceId = parsedId.id
  const file = chosenFile(formData)

  return saveEntity<
    InvoiceUpdateInput,
    InvoiceFormState,
    { id: InvoiceId; file: { fileKey: string } | null },
    InvoiceWriteError | MissionFileError
  >({
    actionName: "updateInvoice",
    events: { success: "invoice:updated", failure: "invoice:update_failed" },
    schema: invoiceUpdateSchema,
    input: values,
    persist: withFormVersion(formData, (data: InvoiceUpdateInput, version) =>
      updateInvoice(invoiceId, data, file, new Date(), version),
    ),
    successLogFields: (_data, written) => ({
      id: written.id,
      ...(written.file && { key: written.file.fileKey }),
    }),
    invalidateCaches: invalidateAccountingCaches,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<InvoiceFormValues>(values),
  })
}

export async function deleteInvoiceAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, InvoiceId, { code: "not_found" }>({
    actionName: "deleteInvoice",
    events: { success: "invoice:deleted", failure: "invoice:delete_failed" },
    rawId: id,
    idSchema: invoiceIdSchema,
    successLogFields: (invoiceId) => ({ id: invoiceId }),
    run: deleteInvoice,
    ...deleteResult(invalidateAccountingCaches),
  })
}
