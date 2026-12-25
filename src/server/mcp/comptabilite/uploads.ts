import "server-only"

import type { z } from "zod"

import { assertNever } from "@/lib/assert-never"
import { INVOICE_FILE_EXTENSIONS } from "@/lib/comptabilite/invoice-files"
import { invoiceIdSchema, purchaseIdSchema, type InvoiceId, type PurchaseId } from "@/lib/ids"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import {
  saveUrssafDeclaration,
  saveVatDeclaration,
  type DeclarationWriteError,
  type SaveResult,
} from "@/server/comptabilite/declarations"
import { updateInvoice, type InvoiceWriteError } from "@/server/comptabilite/invoices"
import { updatePurchase, type PurchaseWriteError } from "@/server/comptabilite/purchases"
import { notFoundMessage } from "@/server/mcp/results"
import { resolvedOrThrow } from "@/server/mcp/upload/attach"
import { fileOf, rejection, stored } from "@/server/mcp/upload/stored-file"
import {
  IMAGE_UPLOAD_EXTENSIONS,
  type DomainUploads,
  type StoredUpload,
  type UploadExtension,
  type UploadStoreError,
  type UploadTarget,
} from "@/server/mcp/upload/targets"
import type { MissionFileError, StoredFileChange } from "@/server/missions/storage"
import { findPurchaseState } from "@/server/queries/comptabilite"
import { fail, type DomainResult } from "@/server/result"

import type { DeclarationEntity } from "./declaration-tools"
import { findInvoice } from "./entities/invoice"
import * as urssaf from "./entities/urssaf-declaration"
import * as vat from "./entities/vat-declaration"

// Deux noms d'emplacement : le socle indexe les types acceptés par `slot`, pas par entité.
const INVOICE_SLOT = "pdf"
const RECEIPT_SLOT = "receipt"

const RECEIPT_EXTENSIONS = [
  ...IMAGE_UPLOAD_EXTENSIONS,
  "pdf",
] as const satisfies readonly UploadExtension[]

const DOCS = `Targets: { entity: "invoice", id, slot: "${INVOICE_SLOT}" } attaches the PDF of an existing invoice (PDF only; comptabilite_search and comptabilite_query give its id). { entity: "purchase", id, slot: "${RECEIPT_SLOT}" } attaches the supplier's invoice of an existing purchase (PDF or image). { entity: "urssaf-declaration" or "vat-declaration", id, slot: "${RECEIPT_SLOT}" } attaches the receipt of a declaration (PDF or image), id being the key of its period (urssaf:YYYY-MM or vat:<KIND>:YYYY-MM-DD); the period needs a record, which comptabilite_update creates. A record holds one file: the upload replaces the one it had. No target takes name, and there is no fixed file: leave name and file out. The answer of the upload gives the key of the stored file, and its cascade the key of the file it replaced.`

interface DeclarationTarget {
  readonly idSchema: z.ZodType<string>
  readonly periodNotFound: string
  readonly find: (periodId: string) => Promise<{
    readonly label: string
    readonly record: { readonly version: string } | null
  } | null>
  // La version relue fait échouer l'écriture d'une fiche effacée entre-temps, que le domaine recréerait sinon.
  readonly attach: (
    periodId: string,
    file: File,
    expectedVersion: string,
  ) => Promise<SaveResult<unknown>>
}

const DECLARATION_TARGETS: Record<DeclarationEntity, DeclarationTarget> = {
  "urssaf-declaration": {
    idSchema: urssaf.periodKey.schema,
    periodNotFound: urssaf.PERIOD_NOT_FOUND,
    find: urssaf.findPeriod,
    attach: (periodId, file, expectedVersion) =>
      saveUrssafDeclaration(urssaf.periodKey.parse(periodId), {}, file, {
        now: new Date(),
        expectedVersion,
      }),
  },
  "vat-declaration": {
    idSchema: vat.periodKey.schema,
    periodNotFound: vat.PERIOD_NOT_FOUND,
    find: vat.findPeriod,
    attach: (periodId, file, expectedVersion) => {
      const { declarationKind, periodStart } = vat.periodKey.parse(periodId)
      return saveVatDeclaration(declarationKind, periodStart, {}, file, {
        now: new Date(),
        expectedVersion,
      })
    },
  },
}

type Resolution =
  | { message: string }
  | { kind: "invoice"; id: InvoiceId }
  | { kind: "purchase"; id: PurchaseId }
  | { kind: "receipt"; entity: DeclarationEntity; periodId: string }

const wrongSlot = (noun: string, slot: string): string => `${noun} takes the slot "${slot}".`

function resolveReceipt(entity: DeclarationEntity, slot: string, id: string): Resolution {
  if (slot !== RECEIPT_SLOT) return { message: wrongSlot("A declaration", RECEIPT_SLOT) }
  const parsed = DECLARATION_TARGETS[entity].idSchema.safeParse(id)
  return parsed.success
    ? { kind: "receipt", entity, periodId: parsed.data }
    : { message: parsed.error.issues.map(({ message }) => message).join(" ") }
}

function resolveTarget(target: UploadTarget): Resolution {
  if (target.kind === "file") {
    return {
      message:
        'The comptabilite domain has no fixed file to replace. Pass entity "invoice", "purchase", "urssaf-declaration" or "vat-declaration", with id and slot.',
    }
  }
  if (target.name !== undefined) {
    return { message: "An accounting file takes no name: leave name out." }
  }
  switch (target.entity) {
    case "invoice": {
      if (target.slot !== INVOICE_SLOT) return { message: wrongSlot("An invoice", INVOICE_SLOT) }
      const id = invoiceIdSchema.safeParse(target.id)
      return id.success
        ? { kind: "invoice", id: id.data }
        : { message: notFoundMessage("comptabilite", "invoice") }
    }
    case "purchase": {
      if (target.slot !== RECEIPT_SLOT) return { message: wrongSlot("A purchase", RECEIPT_SLOT) }
      const id = purchaseIdSchema.safeParse(target.id)
      return id.success
        ? { kind: "purchase", id: id.data }
        : { message: notFoundMessage("comptabilite", "purchase") }
    }
    case "urssaf-declaration":
    case "vat-declaration":
      return resolveReceipt(target.entity, target.slot, target.id)
    default:
      return { message: `Unknown entity "${target.entity}" for the comptabilite domain.` }
  }
}

const noRecord = (entity: DeclarationEntity, periodId: string, label: string): string =>
  `The period "${label}" has no record yet, and a receipt is attached to a record. Call comptabilite_update first (entity ${entity}, id ${periodId}) with what you know of the declaration, such as declaredOn, then call comptabilite_upload again.`

async function checkRecord(resolution: Exclude<Resolution, { message: string }>) {
  switch (resolution.kind) {
    case "invoice":
      return (await findInvoice(resolution.id)) === null
        ? notFoundMessage("comptabilite", "invoice")
        : null
    case "purchase":
      return (await findPurchaseState(resolution.id)) === null
        ? notFoundMessage("comptabilite", "purchase")
        : null
    case "receipt": {
      const { entity, periodId } = resolution
      const { find, periodNotFound } = DECLARATION_TARGETS[entity]
      const period = await find(periodId)
      if (period === null) return periodNotFound
      return period.record === null ? noRecord(entity, periodId, period.label) : null
    }
    default:
      return assertNever(resolution)
  }
}

// Le patch est vide : un refus du domaine vient des valeurs déjà stockées, que l'agent peut corriger.
function writeRejection(
  error: InvoiceWriteError | PurchaseWriteError | DeclarationWriteError | MissionFileError,
): UploadStoreError {
  switch (error.code) {
    case "not_found":
    case "period_not_found":
    // Seules les déclarations envoient une version : la fiche relue a été effacée ou réécrite.
    case "stale":
      return { code: "target_gone" }
    case "file_empty":
    case "file_too_large":
    case "file_type_mismatch":
    case "file_type_not_allowed":
      return rejection(error)
    case "report_not_found":
    case "opportunity_not_accepted":
    case "invoice_exists":
    case "number_taken":
    case "number_invalid":
    case "number_month_mismatch":
    case "quantity_required":
    case "vat_base_without_rate":
    case "vat_base_exceeds_total":
    case "issued_before_month":
    case "paid_before_issue":
    case "paid_in_future":
    case "invoice_taken":
    case "vat_required":
    case "vat_not_allowed":
    case "vat_too_high":
    case "expense_not_found":
    case "expense_not_professional":
    case "debit_without_declaration":
    case "deposit_required":
    case "deposit_not_allowed":
    case "deductible_not_allowed":
      return {
        code: "file_rejected",
        reason: `The file is not attached: the stored values of the record are refused (${error.code}). Read it with comptabilite_fetch and correct it with comptabilite_update.`,
      }
    default:
      return assertNever(error)
  }
}

function attached(change: StoredFileChange | null): DomainResult<StoredUpload, UploadStoreError> {
  if (change === null) throw new Error("A write with a file returns the change of its file")
  return stored(change, revalidateAdminPages)
}

export const comptabiliteUploads: DomainUploads = {
  docs: DOCS,
  entities: ["invoice", "purchase", "urssaf-declaration", "vat-declaration"],
  slots: { [INVOICE_SLOT]: INVOICE_FILE_EXTENSIONS, [RECEIPT_SLOT]: RECEIPT_EXTENSIONS },
  files: {},
  async check(target) {
    const resolution = resolveTarget(target)
    if ("message" in resolution) return resolution.message
    return checkRecord(resolution)
  },
  async store(target, { bytes, extension }) {
    const resolution = resolvedOrThrow(resolveTarget(target))
    switch (resolution.kind) {
      case "invoice": {
        const invoice = await findInvoice(resolution.id)
        if (invoice === null) return fail({ code: "target_gone" })

        const updated = await updateInvoice(
          resolution.id,
          {},
          fileOf(invoice.number, extension, bytes),
          new Date(),
        )
        return updated.ok ? attached(updated.value.file) : fail(writeRejection(updated.error))
      }
      case "purchase": {
        const purchase = await findPurchaseState(resolution.id)
        if (purchase === null) return fail({ code: "target_gone" })

        const updated = await updatePurchase(
          resolution.id,
          {},
          fileOf(purchase.label, extension, bytes),
          new Date(),
        )
        return updated.ok ? attached(updated.value.file) : fail(writeRejection(updated.error))
      }
      case "receipt": {
        const { find, attach } = DECLARATION_TARGETS[resolution.entity]
        const period = await find(resolution.periodId)
        // Sans cette garde, l'écriture du domaine recréerait la fiche effacée depuis le ticket.
        if (!period?.record) return fail({ code: "target_gone" })

        const saved = await attach(
          resolution.periodId,
          fileOf(period.label, extension, bytes),
          period.record.version,
        )
        return saved.ok ? attached(saved.value.file) : fail(writeRejection(saved.error))
      }
      default:
        return assertNever(resolution)
    }
  },
}
