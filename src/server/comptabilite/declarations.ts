import "server-only"

import type { Prisma, VatDeclarationKind } from "@/generated/prisma/client"
import {
  isSameVatPeriod,
  urssafDefaultDueOn,
  urssafMonths,
  vatPeriods,
} from "@/lib/comptabilite/declarations"
import { formatPeriodId, vatPeriodKey, type PeriodId } from "@/lib/comptabilite/period-ids"
import { assignVatPurchases } from "@/lib/comptabilite/purchase-periods"
import { zonedToday } from "@/lib/date-time"
import {
  urssafDeclarationIdSchema,
  vatDeclarationIdSchema,
  type PurchaseId,
  type UrssafDeclarationId,
  type VatDeclarationId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import { debitIssue } from "@/lib/schemas/declaration-tracking"
import type { UrssafDeclarationInput } from "@/lib/schemas/urssaf-declaration"
import type { VatDeclarationInput } from "@/lib/schemas/vat-declaration"
import {
  type MissionFileError,
  type StoredFileChange,
  type StoredMissionFile,
  withOptionalFile,
} from "@/server/missions/storage"
import { notFoundOnMissing } from "@/server/missions/workstream-writes"
import { checkRowVersion } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

import { readPublisherRates } from "./accounting-rates"
import {
  readPaidInvoices,
  readVatPurchases,
  readVatRegime,
  urssafPeriodAmounts,
  vatPeriodAmounts,
} from "./declaration-amounts"
import { discardDeclarationFile, withStoredDeclarationFile } from "./storage"

export type DeclarationWriteError =
  | { code: "period_not_found" }
  | { code: "debit_without_declaration" }
  | { code: "deposit_required" }
  | { code: "deposit_not_allowed" }
  | { code: "deductible_not_allowed" }
  | StaleError

export interface SaveOptions {
  // Les périodes déclarables dépendent du jour.
  readonly now: Date
  // Version à l'ouverture du formulaire, `null` si la période n'avait pas de fiche ; absente (chemin agent), aucun contrôle.
  readonly expectedVersion?: string | null
}

export type SaveResult<Id> = DomainResult<
  { id: Id; file: StoredFileChange | null },
  DeclarationWriteError | MissionFileError
>

// Une période sans fiche n'a aucune ligne à verrouiller : la clé nomme la période.
async function lockPeriod(tx: Prisma.TransactionClient, id: PeriodId): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${formatPeriodId(id)}))`
}

function isStaleRecord(
  row: { updatedAt: Date } | null,
  expected: SaveOptions["expectedVersion"],
): boolean {
  if (expected === null) return row !== null
  return !checkRowVersion(row, expected).ok
}

// Champ absent du patch : valeur stockée ; `null` efface.
const merged = <T>(entered: T | null | undefined, stored: T | null | undefined): T | null =>
  entered === undefined ? (stored ?? null) : entered

// Copie des montants : posée à la première déclaration, gardée ensuite, effacée avec elle.
async function frozenAmounts<T extends Record<string, number | null>>(
  stored: { readonly declaredOn: Date | null } | null,
  declaredOn: Date | null,
  current: () => Promise<T>,
  cleared: Record<keyof T, null>,
): Promise<T | Record<keyof T, null> | undefined> {
  if (declaredOn === null) return cleared
  return stored?.declaredOn ? undefined : current()
}

async function saveInPeriod<Id>(
  period: PeriodId,
  file: File | null,
  write: (
    tx: Prisma.TransactionClient,
    stored: StoredMissionFile | null,
  ) => Promise<DomainResult<{ id: Id; previousFileKey: string | null }, DeclarationWriteError>>,
): Promise<SaveResult<Id>> {
  const result = await withOptionalFile(file, withStoredDeclarationFile, (stored) =>
    prisma.$transaction(
      async (
        tx,
      ): Promise<
        DomainResult<{ id: Id; file: StoredFileChange | null }, DeclarationWriteError>
      > => {
        await lockPeriod(tx, period)
        const written = await write(tx, stored)
        if (!written.ok) return written
        const { id, previousFileKey } = written.value
        return ok({ id, file: stored && { fileKey: stored.fileKey, previousFileKey } })
      },
    ),
  )
  // Après le commit seulement : un remplacement annulé garde son ancien fichier.
  if (result.ok && result.value.file?.previousFileKey) {
    await discardDeclarationFile(result.value.file.previousFileKey)
  }
  return result
}

export function saveUrssafDeclaration(
  month: Date,
  patch: Partial<UrssafDeclarationInput>,
  file: File | null,
  { now, expectedVersion }: SaveOptions,
): Promise<SaveResult<UrssafDeclarationId>> {
  return saveInPeriod({ kind: "urssaf", month }, file, async (tx, stored) => {
    const records = await tx.urssafDeclaration.findMany()
    const row = records.find((record) => record.month.getTime() === month.getTime()) ?? null
    if (isStaleRecord(row, expectedVersion)) return fail({ code: "stale" })

    const invoices = await readPaidInvoices(tx)
    const months = urssafMonths(
      invoices.map(({ paidOn }) => paidOn),
      records.map((record) => record.month),
      zonedToday(now),
    )
    if (!months.some((known) => known.getTime() === month.getTime())) {
      return fail({ code: "period_not_found" })
    }

    const tracking = {
      declaredOn: merged(patch.declaredOn, row?.declaredOn),
      debitedOn: merged(patch.debitedOn, row?.debitedOn),
      dueOn: merged(patch.dueOn, row?.dueOn) ?? urssafDefaultDueOn(month),
      notes: merged(patch.notes, row?.notes),
    }
    if (debitIssue(tracking) !== null) return fail({ code: "debit_without_declaration" })

    const data = {
      ...tracking,
      ...stored,
      ...(await frozenAmounts(
        row,
        tracking.declaredOn,
        async () => {
          const rates = await readPublisherRates(tx)
          const { revenueEuros, contributions } = urssafPeriodAmounts(month, invoices, rates)
          return {
            declaredRevenueEuros: revenueEuros,
            declaredContributionsEuros:
              contributions.kind === "computed" ? contributions.euros : null,
          }
        },
        { declaredRevenueEuros: null, declaredContributionsEuros: null },
      )),
    }
    const saved = await tx.urssafDeclaration.upsert({
      where: { month },
      create: { month, ...data },
      update: data,
      select: { id: true },
    })
    return ok({
      id: urssafDeclarationIdSchema.parse(saved.id),
      previousFileKey: row?.fileKey ?? null,
    })
  })
}

// Une écriture d'achat en cours se termine avant la lecture : la déclaration ne fige pas un montant périmé. Dans l'ordre des ids : deux déclarations ne s'interbloquent pas.
async function lockFreePurchases(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "freelance"."Purchase" WHERE "vatDeclarationId" IS NULL ORDER BY id FOR UPDATE`
}

// La première déclaration rattache les achats qu'elle a comptés, le retrait de sa date les rend tous.
async function relinkPurchases(
  tx: Prisma.TransactionClient,
  vatDeclarationId: VatDeclarationId,
  { declaredOn, wasDeclared }: { declaredOn: Date | null; wasDeclared: boolean },
  counted: readonly PurchaseId[],
): Promise<void> {
  if (declaredOn === null) {
    await tx.purchase.updateMany({ where: { vatDeclarationId }, data: { vatDeclarationId: null } })
  } else if (!wasDeclared) {
    await tx.purchase.updateMany({
      where: { id: { in: [...counted] }, vatDeclarationId: null },
      data: { vatDeclarationId },
    })
  }
}

// Un acompte ne se déduit d'aucun régime : seul celui déjà stocké se modifie.
export function saveVatDeclaration(
  kind: VatDeclarationKind,
  periodStart: Date,
  patch: Partial<VatDeclarationInput>,
  file: File | null,
  { now, expectedVersion }: SaveOptions,
): Promise<SaveResult<VatDeclarationId>> {
  return saveInPeriod(
    { kind: "vat", declarationKind: kind, periodStart },
    file,
    async (tx, stored) => {
      await lockFreePurchases(tx)
      const records = await tx.vatDeclaration.findMany()
      const row = records.find((record) => isSameVatPeriod(record, { kind, periodStart })) ?? null
      if (isStaleRecord(row, expectedVersion)) return fail({ code: "stale" })

      const regime = await readVatRegime(tx)
      const { periods } = vatPeriods(regime, records, zonedToday(now))
      const period = periods.find((known) => isSameVatPeriod(known, { kind, periodStart }))
      if (!period) return fail({ code: "period_not_found" })

      const entered = {
        declaredOn: merged(patch.declaredOn, row?.declaredOn),
        debitedOn: merged(patch.debitedOn, row?.debitedOn),
        dueOn: merged(patch.dueOn, row?.dueOn),
        notes: merged(patch.notes, row?.notes),
        otherDeductibleCents: merged(patch.otherDeductibleCents, row?.otherDeductibleCents),
        depositCents: merged(patch.depositCents, row?.depositCents),
      }
      if (debitIssue(entered) !== null) return fail({ code: "debit_without_declaration" })
      if (kind === "ACOMPTE_3514") {
        if (entered.depositCents === null) return fail({ code: "deposit_required" })
        if (entered.otherDeductibleCents !== null) return fail({ code: "deductible_not_allowed" })
      } else if (entered.depositCents !== null) {
        return fail({ code: "deposit_not_allowed" })
      }

      const assigned = assignVatPurchases(
        await readVatPurchases(tx),
        periods,
        records,
        regime.vatLiableSince,
      )
      const purchases = assigned.get(vatPeriodKey({ kind, periodStart })) ?? []

      const data = {
        ...entered,
        ...stored,
        ...(await frozenAmounts(
          row,
          entered.declaredOn,
          async () => {
            const invoices = await readPaidInvoices(tx)
            const amounts = vatPeriodAmounts(period, invoices, entered, records, purchases)
            return {
              declaredBaseCents: amounts.baseCents,
              declaredCollectedCents: amounts.collectedCents,
              declaredSelfAssessedCents: amounts.selfAssessedCents,
              declaredPurchaseVatCents: amounts.purchaseVatCents,
            }
          },
          {
            declaredBaseCents: null,
            declaredCollectedCents: null,
            declaredSelfAssessedCents: null,
            declaredPurchaseVatCents: null,
          },
        )),
      }
      const saved = await tx.vatDeclaration.upsert({
        where: { kind_periodStart: { kind, periodStart } },
        create: { kind, periodStart, periodEnd: period.periodEnd, ...data },
        update: data,
        select: { id: true },
      })
      const id = vatDeclarationIdSchema.parse(saved.id)
      await relinkPurchases(
        tx,
        id,
        { declaredOn: entered.declaredOn, wasDeclared: Boolean(row?.declaredOn) },
        purchases.map((purchase) => purchase.id),
      )
      return ok({ id, previousFileKey: row?.fileKey ?? null })
    },
  )
}

type ClearResult = DomainResult<{ removedFile: string | null }, { code: "not_found" }>

async function clearInPeriod(
  period: PeriodId,
  remove: (tx: Prisma.TransactionClient) => Promise<{ fileKey: string | null }>,
): Promise<ClearResult> {
  const removed = await notFoundOnMissing(() =>
    prisma.$transaction(async (tx) => {
      await lockPeriod(tx, period)
      return remove(tx)
    }),
  )
  if (!removed.ok) return removed

  const removedFile = removed.value.fileKey
  // Après le commit seulement : une suppression annulée garde son objet.
  if (removedFile !== null) await discardDeclarationFile(removedFile)
  return ok({ removedFile })
}

export function clearUrssafDeclaration(month: Date): Promise<ClearResult> {
  return clearInPeriod({ kind: "urssaf", month }, (tx) =>
    tx.urssafDeclaration.delete({ where: { month }, select: { fileKey: true } }),
  )
}

export function clearVatDeclaration(
  kind: VatDeclarationKind,
  periodStart: Date,
): Promise<ClearResult> {
  return clearInPeriod({ kind: "vat", declarationKind: kind, periodStart }, (tx) =>
    tx.vatDeclaration.delete({
      where: { kind_periodStart: { kind, periodStart } },
      select: { fileKey: true },
    }),
  )
}
