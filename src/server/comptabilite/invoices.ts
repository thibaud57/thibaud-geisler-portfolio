import "server-only"

import { htCents, type InvoiceLine } from "@/lib/comptabilite/invoice-amounts"
import { checkInvoiceNumber, invoiceDefaultsFor } from "@/lib/comptabilite/invoices"
import { zonedToday } from "@/lib/date-time"
import { invoiceIdSchema, type InvoiceId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { InvoiceCreateInput, InvoiceUpdateInput } from "@/lib/schemas/invoice"
import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import {
  lockAcceptedOpportunity,
  lockOwnedRow,
  readOwnerOpportunityId,
} from "@/server/missions/locks"
import type {
  MissionFileError,
  StoredFileChange,
  StoredMissionFile,
} from "@/server/missions/storage"
import { notFoundOnMissing } from "@/server/missions/workstream-writes"
import { checkRowVersion } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

import { discardInvoiceFile, withStoredInvoiceFile } from "./storage"

export type InvoiceWriteError =
  | { code: "not_found" }
  | { code: "report_not_found" }
  | { code: "opportunity_not_accepted" }
  | { code: "invoice_exists" }
  | { code: "number_taken" }
  | { code: "number_invalid" }
  | { code: "number_month_mismatch" }
  | { code: "quantity_required" }
  | { code: "vat_base_without_rate" }
  | { code: "vat_base_exceeds_total" }
  | { code: "issued_before_month" }
  | { code: "paid_before_issue" }
  | { code: "paid_in_future" }
  | StaleError

// Valeurs d'une facture telles qu'elles seront en base : saisies à la création, ligne fusionnée avec le patch ensuite.
interface ResultingInvoice extends InvoiceLine {
  readonly month: Date
  readonly number: string
  readonly issuedOn: Date
  readonly paidOn: Date | null
}

function numberRefusal(number: string, issuedOn: Date): InvoiceWriteError | null {
  const checked = checkInvoiceNumber(number, issuedOn)
  return checked.ok ? null : { code: checked.code }
}

// Avant les `CHECK` : un refus métier plutôt qu'une erreur brute de la base.
function refusalFor(invoice: ResultingInvoice, now: Date): InvoiceWriteError | null {
  const number = numberRefusal(invoice.number, invoice.issuedOn)
  if (number) return number

  if (invoice.vatBaseCents !== null) {
    if (!invoice.vatRateBp) return { code: "vat_base_without_rate" }
    if (invoice.vatBaseCents > htCents(invoice)) return { code: "vat_base_exceeds_total" }
  }
  if (invoice.issuedOn < invoice.month) return { code: "issued_before_month" }
  if (invoice.paidOn !== null && invoice.paidOn < invoice.issuedOn) {
    return { code: "paid_before_issue" }
  }
  if (invoice.paidOn !== null && invoice.paidOn > zonedToday(now)) {
    return { code: "paid_in_future" }
  }
  return null
}

// Attribution par contrainte : le numéro, ou le couple mission et mois.
function takenRefusal(err: unknown): InvoiceWriteError | null {
  if (!isPrismaError(err, "P2002")) return null

  const constraint = violatedConstraint(err)
  if (constraint?.includes("number")) return { code: "number_taken" }
  if (constraint?.includes("month")) return { code: "invoice_exists" }
  return null
}

async function refusingTaken<T>(
  write: () => Promise<DomainResult<T, InvoiceWriteError>>,
): Promise<DomainResult<T, InvoiceWriteError>> {
  try {
    return await write()
  } catch (err) {
    const taken = takenRefusal(err)
    if (taken) return fail(taken)
    throw err
  }
}

// Le PDF est facultatif : sans lui, rien à déposer.
function withOptionalFile<T, E extends { code: string }>(
  file: File | null,
  write: (stored: StoredMissionFile | null) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | MissionFileError>> {
  return file === null ? write(null) : withStoredInvoiceFile(file, write)
}

export async function createInvoice(
  input: InvoiceCreateInput,
  file: File | null,
  now: Date,
): Promise<DomainResult<{ id: InvoiceId }, InvoiceWriteError | MissionFileError>> {
  const malformed = numberRefusal(input.number, input.issuedOn)
  if (malformed) return fail(malformed)

  const { activityReportId, ...entered } = input

  return withOptionalFile(file, async (stored) => {
    const opportunityId = await readOwnerOpportunityId("ActivityReport", activityReportId)
    if (!opportunityId) return fail<InvoiceWriteError>({ code: "report_not_found" })

    return refusingTaken(() =>
      prisma.$transaction(
        async (tx): Promise<DomainResult<{ id: InvoiceId }, InvoiceWriteError>> => {
          const refused = await lockAcceptedOpportunity(tx, opportunityId)
          if (refused) {
            return fail(refused.code === "not_found" ? { code: "report_not_found" } : refused)
          }

          const report = await tx.activityReport.findUnique({
            where: { id: activityReportId },
            select: {
              month: true,
              workedDays: true,
              phaseId: true,
              phase: { select: { dailyRate: true, contractorId: true } },
            },
          })
          if (!report) return fail({ code: "report_not_found" })

          const defaults = invoiceDefaultsFor(report, report.phase)
          // Le CRA compte en jours : des heures se saisissent.
          const quantity =
            entered.quantity ?? (entered.unit === "JOUR" ? defaults.quantity : undefined)
          if (!quantity) return fail({ code: "quantity_required" })

          const invoice = {
            ...entered,
            month: report.month,
            quantity,
            dailyRate: entered.dailyRate ?? defaults.dailyRate,
          }
          const refusal = refusalFor(invoice, now)
          if (refusal) return fail(refusal)

          const created = await tx.invoice.create({
            data: {
              ...invoice,
              ...stored,
              opportunityId,
              phaseId: report.phaseId,
              contractorId: report.phase.contractorId,
            },
            select: { id: true },
          })
          return ok({ id: invoiceIdSchema.parse(created.id) })
        },
      ),
    )
  })
}

// Champ absent du patch : valeur stockée ; `null` efface.
function mergedInvoice(stored: ResultingInvoice, patch: InvoiceUpdateInput): ResultingInvoice {
  return {
    month: stored.month,
    number: patch.number ?? stored.number,
    issuedOn: patch.issuedOn ?? stored.issuedOn,
    paidOn: patch.paidOn !== undefined ? patch.paidOn : stored.paidOn,
    unit: patch.unit ?? stored.unit,
    quantity: patch.quantity ?? stored.quantity,
    dailyRate: patch.dailyRate ?? stored.dailyRate,
    vatRateBp: patch.vatRateBp !== undefined ? patch.vatRateBp : stored.vatRateBp,
    vatBaseCents: patch.vatBaseCents !== undefined ? patch.vatBaseCents : stored.vatBaseCents,
  }
}

export async function updateInvoice(
  id: InvoiceId,
  patch: InvoiceUpdateInput,
  file: File | null,
  now: Date,
  expectedVersion?: string,
): Promise<
  DomainResult<
    { id: InvoiceId; file: StoredFileChange | null },
    InvoiceWriteError | MissionFileError
  >
> {
  const opportunityId = await readOwnerOpportunityId("Invoice", id)
  if (!opportunityId) return fail({ code: "not_found" })

  const result = await withOptionalFile(file, (stored) =>
    refusingTaken(() =>
      prisma.$transaction(
        async (tx): Promise<DomainResult<{ file: StoredFileChange | null }, InvoiceWriteError>> => {
          await lockOwnedRow(tx, opportunityId, "Invoice", id)
          const row = await tx.invoice.findUnique({ where: { id } })
          const version = checkRowVersion(row, expectedVersion)
          if (!version.ok) return version
          if (!row) return fail({ code: "not_found" })

          // La quantité stockée est dans l'ancienne unité : la garder fausserait le montant.
          if (patch.unit !== undefined && patch.unit !== row.unit && patch.quantity === undefined) {
            return fail({ code: "quantity_required" })
          }
          const refusal = refusalFor(mergedInvoice(row, patch), now)
          if (refusal) return fail(refusal)

          await tx.invoice.update({ where: { id }, data: { ...patch, ...stored } })
          return ok({
            file: stored && { fileKey: stored.fileKey, previousFileKey: row.fileKey },
          })
        },
      ),
    ),
  )
  if (!result.ok) return result

  // Après le commit seulement : un remplacement annulé garde son ancien fichier.
  const change = result.value.file
  if (change?.previousFileKey) await discardInvoiceFile(change.previousFileKey)
  return ok({ id, file: change })
}

export async function deleteInvoice(
  id: InvoiceId,
): Promise<DomainResult<{ removedFile: string | null }, { code: "not_found" }>> {
  const opportunityId = await readOwnerOpportunityId("Invoice", id)
  if (!opportunityId) return fail({ code: "not_found" })

  const deleted = await notFoundOnMissing(() =>
    prisma.$transaction(async (tx) => {
      await lockOwnedRow(tx, opportunityId, "Invoice", id)
      return tx.invoice.delete({ where: { id }, select: { fileKey: true } })
    }),
  )
  if (!deleted.ok) return deleted

  const removedFile = deleted.value.fileKey
  // Après le commit seulement : une suppression annulée garde son objet.
  if (removedFile !== null) await discardInvoiceFile(removedFile)
  return ok({ removedFile })
}
