import "server-only"

import type { Prisma, Purchase } from "@/generated/prisma/client"
import { vatAmountIssue } from "@/lib/comptabilite/purchases"
import { zonedToday } from "@/lib/date-time"
import { purchaseIdSchema, type ExpenseId, type PurchaseId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { PurchaseCreateInput, PurchaseUpdateInput } from "@/lib/schemas/purchase"
import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import {
  type MissionFileError,
  type StoredFileChange,
  withOptionalFile,
} from "@/server/missions/storage"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { discardPurchaseFile, withStoredPurchaseFile } from "./storage"

export type PurchaseWriteError =
  | { code: "not_found" }
  | { code: "invoice_taken" }
  | { code: "vat_required" }
  | { code: "vat_not_allowed" }
  | { code: "vat_too_high" }
  | { code: "paid_in_future" }
  | { code: "expense_not_found" }
  | { code: "expense_not_professional" }
  | StaleError

// Valeurs d'un achat telles qu'elles seront en base : saisies à la création, ligne fusionnée avec le patch ensuite.
type ResultingPurchase = Pick<
  Purchase,
  "supplier" | "invoiceNumber" | "vatKind" | "htCents" | "vatCents" | "paidOn"
>

// Avant les `CHECK` : un refus métier plutôt qu'une erreur brute de la base.
function refusalFor(purchase: ResultingPurchase, now: Date): PurchaseWriteError | null {
  const { vatKind, htCents, vatCents } = purchase
  if (vatKind !== "FACTUREE" && vatCents !== null) return { code: "vat_not_allowed" }
  const issue = vatAmountIssue(vatKind, htCents, vatCents)
  if (issue !== null) return { code: issue }
  if (purchase.paidOn !== null && purchase.paidOn > zonedToday(now)) {
    return { code: "paid_in_future" }
  }
  return null
}

// La dépense se verrouille avant l'achat, dans l'ordre de sa suppression qui vide ensuite ses achats : pas d'interblocage.
// `undefined` (patch qui n'en dit rien) et `null` (lien défait) ne verrouillent ni ne contrôlent rien.
async function budgetLineRefusal(
  tx: Prisma.TransactionClient,
  expenseId: ExpenseId | null | undefined,
): Promise<PurchaseWriteError | null> {
  if (!expenseId) return null

  await lockRow(tx, "Expense", expenseId)
  const expense = await tx.expense.findUnique({
    where: { id: expenseId },
    select: { usage: true },
  })
  if (!expense) return { code: "expense_not_found" }
  return expense.usage === "PRO" ? null : { code: "expense_not_professional" }
}

// `equals` insensible à la casse part en `ILIKE` sans échappement : `_`, `%` et `\` y seraient des jokers.
const sameText = (value: string) => ({
  equals: value.replace(/[\\%_]/g, "\\$&"),
  mode: "insensitive" as const,
})

// La facture cherchée n'a pas encore de ligne à verrouiller : la clé la nomme, sans la casse.
async function lockInvoice(
  tx: Prisma.TransactionClient,
  supplier: string,
  invoiceNumber: string,
): Promise<void> {
  const key = `purchase:${supplier}:${invoiceNumber}`.toLowerCase()
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`
}

// La contrainte d'unicité distingue la casse : la même facture saisie autrement se cherche avant l'écriture.
async function isInvoiceTaken(
  tx: Prisma.TransactionClient,
  { supplier, invoiceNumber }: ResultingPurchase,
  ownId?: PurchaseId,
): Promise<boolean> {
  if (invoiceNumber === null) return false

  await lockInvoice(tx, supplier, invoiceNumber)
  const same = await tx.purchase.findFirst({
    where: {
      supplier: sameText(supplier),
      invoiceNumber: sameText(invoiceNumber),
      ...(ownId && { id: { not: ownId } }),
    },
    select: { id: true },
  })
  return same !== null
}

// Filet de la contrainte d'unicité, pour une ligne écrite sans ce verrou.
async function refusingTaken<T>(
  write: () => Promise<DomainResult<T, PurchaseWriteError>>,
): Promise<DomainResult<T, PurchaseWriteError>> {
  try {
    return await write()
  } catch (err) {
    if (isPrismaError(err, "P2002") && violatedConstraint(err)?.includes("invoiceNumber")) {
      return fail({ code: "invoice_taken" })
    }
    throw err
  }
}

export async function createPurchase(
  input: PurchaseCreateInput,
  file: File | null,
  now: Date,
): Promise<DomainResult<{ id: PurchaseId }, PurchaseWriteError | MissionFileError>> {
  const refusal = refusalFor(input, now)
  if (refusal) return fail(refusal)

  return withOptionalFile(file, withStoredPurchaseFile, (stored) =>
    refusingTaken(() =>
      prisma.$transaction(
        async (tx): Promise<DomainResult<{ id: PurchaseId }, PurchaseWriteError>> => {
          const lineRefusal = await budgetLineRefusal(tx, input.expenseId)
          if (lineRefusal) return fail(lineRefusal)
          if (await isInvoiceTaken(tx, input)) return fail({ code: "invoice_taken" })

          const created = await tx.purchase.create({
            data: { ...input, ...stored },
            select: { id: true },
          })
          return ok({ id: purchaseIdSchema.parse(created.id) })
        },
      ),
    ),
  )
}

// Champ absent du patch : valeur stockée ; `null` efface.
function mergedPurchase(stored: ResultingPurchase, patch: PurchaseUpdateInput): ResultingPurchase {
  const vatKind = patch.vatKind ?? stored.vatKind
  // Le type qui quitte la TVA facturée emporte le montant stocké.
  const keptVatCents = vatKind === "FACTUREE" ? stored.vatCents : null
  return {
    supplier: patch.supplier ?? stored.supplier,
    invoiceNumber: patch.invoiceNumber !== undefined ? patch.invoiceNumber : stored.invoiceNumber,
    vatKind,
    htCents: patch.htCents ?? stored.htCents,
    vatCents: patch.vatCents !== undefined ? patch.vatCents : keptVatCents,
    paidOn: patch.paidOn !== undefined ? patch.paidOn : stored.paidOn,
  }
}

export async function updatePurchase(
  id: PurchaseId,
  patch: PurchaseUpdateInput,
  file: File | null,
  now: Date,
  expectedVersion?: string,
): Promise<
  DomainResult<
    { id: PurchaseId; file: StoredFileChange | null },
    PurchaseWriteError | MissionFileError
  >
> {
  const result = await withOptionalFile(file, withStoredPurchaseFile, (stored) =>
    refusingTaken(() =>
      prisma.$transaction(
        async (
          tx,
        ): Promise<DomainResult<{ file: StoredFileChange | null }, PurchaseWriteError>> => {
          const lineRefusal = await budgetLineRefusal(tx, patch.expenseId)
          await lockRow(tx, "Purchase", id)
          const row = await tx.purchase.findUnique({ where: { id } })
          const version = checkRowVersion(row, expectedVersion)
          if (!version.ok) return version
          if (!row) return fail({ code: "not_found" })

          const purchase = mergedPurchase(row, patch)
          const refusal = refusalFor(purchase, now) ?? lineRefusal
          if (refusal) return fail(refusal)
          if (await isInvoiceTaken(tx, purchase, id)) return fail({ code: "invoice_taken" })

          await tx.purchase.update({
            where: { id },
            data: { ...patch, vatCents: purchase.vatCents, ...stored },
          })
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
  if (change?.previousFileKey) await discardPurchaseFile(change.previousFileKey)
  return ok({ id, file: change })
}

interface RemovedPurchase {
  readonly removedFile: string | null
}
type PurchaseDeletion<E extends { code: string }> = Promise<
  DomainResult<RemovedPurchase, NotFound | E>
>

// Avec la version lue par l'appelant, la suppression est refusée quand l'achat a changé depuis :
// un agent ne supprime pas un achat qu'une déclaration vient de rattacher.
export function deletePurchase(id: PurchaseId): PurchaseDeletion<never>
export function deletePurchase(
  id: PurchaseId,
  expectedVersion: string | undefined,
): PurchaseDeletion<StaleError>
export async function deletePurchase(
  id: PurchaseId,
  expectedVersion?: string,
): PurchaseDeletion<StaleError> {
  const deleted = await prisma.$transaction(async (tx): PurchaseDeletion<StaleError> => {
    await lockRow(tx, "Purchase", id)
    const row = await tx.purchase.findUnique({
      where: { id },
      select: { updatedAt: true, fileKey: true },
    })
    const version = checkRowVersion(row, expectedVersion)
    if (!version.ok) return version
    if (!row) return fail({ code: "not_found" })

    await tx.purchase.delete({ where: { id } })
    return ok({ removedFile: row.fileKey })
  })
  if (!deleted.ok) return deleted

  const { removedFile } = deleted.value
  // Après le commit seulement : une suppression annulée garde son objet.
  if (removedFile !== null) await discardPurchaseFile(removedFile)
  return deleted
}
