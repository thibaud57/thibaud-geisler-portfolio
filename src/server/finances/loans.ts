import "server-only"

import type { LoanBalance, LoanPhase, Prisma } from "@/generated/prisma/client"
import { loanDocumentKey } from "@/lib/asset-keys"
import { zonedToday } from "@/lib/date-time"
import { LOAN_DOCUMENT_EXTENSIONS } from "@/lib/finances/loan-files"
import { planPhaseWrite, type PhasePlanError } from "@/lib/finances/loan-phases"
import { isPrivateLoan, phaseOn, writablePhase } from "@/lib/finances/loans"
import {
  loanBalanceIdSchema,
  loanDocumentIdSchema,
  loanIdSchema,
  loanPhaseIdSchema,
  type LoanBalanceId,
  type LoanDocumentId,
  type LoanId,
  type LoanPhaseId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { LoanBalanceInput, LoanFormInput, LoanPhaseInput } from "@/lib/schemas/loan"
import type { MissionFileError } from "@/server/missions/storage"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { refusingGoneCompany } from "./company-link"
import { discardFinanceFiles, putFinanceFile } from "./storage"

const LOAN_ORPHAN_EVENT = "loan:orphan_file"

export type LoanWriteError =
  | NotFound
  | StaleError
  | { code: "company_not_found" }
  | PhasePlanError
  | { code: "last_balance" }
  | { code: "balance_date_taken" }
  | { code: "balance_out_of_range" }
  | { code: "start_after_balance" }
  | MissionFileError

type LoanErrorOf<TCode extends LoanWriteError["code"]> = Extract<LoanWriteError, { code: TCode }>

export type LoanFormError = LoanErrorOf<
  "not_found" | "stale" | "company_not_found" | "balance_out_of_range" | "start_after_balance"
>
export type LoanPhaseError = LoanErrorOf<
  "not_found" | "stale" | "phase_overlap" | "open_phase_not_last"
>
export type LoanBalanceError = LoanErrorOf<
  "not_found" | "stale" | "balance_out_of_range" | "balance_date_taken"
>
export type LoanBalanceDeleteError = LoanErrorOf<"not_found" | "last_balance">
export type LoanDocumentError = NotFound | MissionFileError

interface LockedLoan {
  readonly updatedAt: Date
  readonly startedOn: Date
  readonly phases: readonly LoanPhase[]
  readonly balances: readonly LoanBalance[]
}

// Le prêt est le verrou et la version de ses enfants. `write` refuse avant sa première écriture : un refus est commité.
function writeOnLoan<T, E extends { code: string }>(
  loanId: LoanId,
  write: (tx: Prisma.TransactionClient, loan: LockedLoan) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | NotFound>> {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Loan", loanId)
    const loan = await tx.loan.findUnique({
      where: { id: loanId },
      select: { updatedAt: true, startedOn: true, phases: true, balances: true },
    })
    if (!loan) return fail<NotFound>({ code: "not_found" })

    const written = await write(tx, loan)
    if (written.ok) {
      await tx.loan.update({ where: { id: loanId }, data: { updatedAt: new Date() } })
    }
    return written
  })
}

const isBalanceOutOfRange = (on: Date, startedOn: Date, today: Date): boolean =>
  on < startedOn || on > today

// Les champs du prêt seul, sa situation du moment à part. La contrepartie de l'autre type est effacée.
function loanData({
  balanceCents,
  balanceOn,
  paymentCents,
  insuranceCents,
  rateBp,
  companyId,
  counterpartyName,
  ...loan
}: LoanFormInput) {
  const counterparty = isPrivateLoan(loan.kind)
    ? { companyId: null, counterpartyName }
    : { companyId, counterpartyName: null }
  return { ...loan, ...counterparty }
}

export async function createLoan(
  input: LoanFormInput,
  today: Date = zonedToday(new Date()),
): Promise<DomainResult<{ id: LoanId }, LoanFormError>> {
  const { balanceCents, balanceOn, paymentCents, insuranceCents, rateBp, startedOn } = input
  if (isBalanceOutOfRange(balanceOn, startedOn, today)) {
    return fail({ code: "balance_out_of_range" })
  }

  return refusingGoneCompany(async () => {
    const created = await prisma.loan.create({
      data: {
        ...loanData(input),
        phases: {
          create: {
            nature: "AMORTISSEMENT",
            startsOn: startedOn,
            rateBp,
            paymentCents,
            insuranceCents,
          },
        },
        balances: { create: { on: balanceOn, balanceCents } },
      },
      select: { id: true },
    })
    return ok({ id: loanIdSchema.parse(created.id) })
  })
}

export function updateLoan(
  id: LoanId,
  input: LoanFormInput,
  expectedVersion?: string,
  today: Date = zonedToday(new Date()),
): Promise<DomainResult<{ id: LoanId }, LoanFormError>> {
  const { balanceCents, balanceOn, paymentCents, insuranceCents, rateBp, startedOn } = input

  return refusingGoneCompany(() =>
    writeOnLoan<{ id: LoanId }, LoanFormError>(id, async (tx, loan) => {
      const version = checkRowVersion(loan, expectedVersion)
      if (!version.ok) return version
      // Avant le restant dû du formulaire : un début repoussé le met lui aussi hors bornes.
      if (loan.balances.some((balance) => balance.on < startedOn)) {
        return fail({ code: "start_after_balance" })
      }
      if (isBalanceOutOfRange(balanceOn, startedOn, today)) {
        return fail({ code: "balance_out_of_range" })
      }

      await tx.loan.update({ where: { id }, data: loanData(input) })
      const current = writablePhase(phaseOn(loan.phases, today))
      if (current) {
        await tx.loanPhase.update({
          where: { id: current.id },
          data: { rateBp, paymentCents, insuranceCents },
        })
      }
      await tx.loanBalance.upsert({
        where: { loanId_on: { loanId: id, on: balanceOn } },
        create: { loanId: id, on: balanceOn, balanceCents },
        update: { balanceCents },
      })
      return ok({ id })
    }),
  )
}

type LoanDeletion<E extends { code: string }> = Promise<
  DomainResult<readonly string[], NotFound | E>
>

// La cascade emporte les lignes des documents, pas leurs objets : ils sont retirés ici, après le commit.
// Avec la version lue par l'appelant, la suppression est refusée quand le prêt a changé depuis :
// un agent ne supprime pas un prêt qui vient de recevoir un document.
export function deleteLoan(id: LoanId): LoanDeletion<never>
export function deleteLoan(id: LoanId, expectedVersion: string): LoanDeletion<StaleError>
export async function deleteLoan(id: LoanId, expectedVersion?: string): LoanDeletion<StaleError> {
  const deleted = await prisma.$transaction(async (tx): LoanDeletion<StaleError> => {
    await lockRow(tx, "Loan", id)
    const loan = await tx.loan.findUnique({
      where: { id },
      select: { updatedAt: true, documents: { select: { fileKey: true } } },
    })
    const version = checkRowVersion(loan, expectedVersion)
    if (!version.ok) return version
    if (!loan) return fail({ code: "not_found" })

    await tx.loan.delete({ where: { id } })
    return ok(loan.documents.map((document) => document.fileKey))
  })
  if (deleted.ok) await discardFinanceFiles(deleted.value, LOAN_ORPHAN_EVENT)
  return deleted
}

export function saveLoanPhase(
  loanId: LoanId,
  phaseId: LoanPhaseId | null,
  input: LoanPhaseInput,
  expectedVersion?: string,
): Promise<DomainResult<{ id: LoanPhaseId }, LoanPhaseError>> {
  return writeOnLoan<{ id: LoanPhaseId }, LoanPhaseError>(loanId, async (tx, loan) => {
    const version = checkRowVersion(loan, expectedVersion)
    if (!version.ok) return version
    const previous = phaseId === null ? null : loan.phases.find((phase) => phase.id === phaseId)
    if (previous === undefined) return fail({ code: "not_found" })
    const others = loan.phases.filter((phase) => phase.id !== phaseId)
    const plan = planPhaseWrite(others, input, previous)
    if (!plan.ok) return plan

    const { host, parts, shifted } = plan.value
    const [kept, resumed] = parts
    if (host && kept) {
      await tx.loanPhase.update({
        where: { id: host.id },
        data: { startsOn: kept.startsOn, endsOn: kept.endsOn },
      })
    }
    if (resumed) {
      await tx.loanPhase.create({ data: { ...resumed, id: undefined } })
    }
    if (shifted) {
      await tx.loanPhase.update({ where: { id: shifted.id }, data: { startsOn: shifted.startsOn } })
    }
    const written =
      phaseId === null
        ? await tx.loanPhase.create({ data: { ...input, loanId }, select: { id: true } })
        : await tx.loanPhase.update({
            where: { id: phaseId },
            data: input,
            select: { id: true },
          })
    return ok({ id: loanPhaseIdSchema.parse(written.id) })
  })
}

export function deleteLoanPhase(
  loanId: LoanId,
  phaseId: LoanPhaseId,
): Promise<DomainResult<true, NotFound>> {
  return writeOnLoan<true, NotFound>(loanId, async (tx, loan) => {
    if (!loan.phases.some((phase) => phase.id === phaseId)) return fail({ code: "not_found" })

    await tx.loanPhase.delete({ where: { id: phaseId } })
    return ok(true)
  })
}

export function saveLoanBalance(
  loanId: LoanId,
  balanceId: LoanBalanceId | null,
  input: LoanBalanceInput,
  expectedVersion?: string,
  today: Date = zonedToday(new Date()),
): Promise<DomainResult<{ id: LoanBalanceId }, LoanBalanceError>> {
  return writeOnLoan<{ id: LoanBalanceId }, LoanBalanceError>(loanId, async (tx, loan) => {
    const version = checkRowVersion(loan, expectedVersion)
    if (!version.ok) return version
    if (balanceId !== null && !loan.balances.some((balance) => balance.id === balanceId)) {
      return fail({ code: "not_found" })
    }
    if (isBalanceOutOfRange(input.on, loan.startedOn, today)) {
      return fail({ code: "balance_out_of_range" })
    }
    const sameDay = loan.balances.find((balance) => balance.on.getTime() === input.on.getTime())
    if (balanceId !== null && sameDay && sameDay.id !== balanceId) {
      return fail({ code: "balance_date_taken" })
    }

    // Un ajout sur un jour déjà relevé le corrige : le prêteur fait foi.
    const targetId = balanceId ?? sameDay?.id
    const written =
      targetId === undefined
        ? await tx.loanBalance.create({ data: { ...input, loanId }, select: { id: true } })
        : await tx.loanBalance.update({
            where: { id: targetId },
            data: input,
            select: { id: true },
          })
    return ok({ id: loanBalanceIdSchema.parse(written.id) })
  })
}

export function deleteLoanBalance(
  loanId: LoanId,
  balanceId: LoanBalanceId,
): Promise<DomainResult<true, LoanBalanceDeleteError>> {
  return writeOnLoan<true, LoanBalanceDeleteError>(loanId, async (tx, loan) => {
    if (!loan.balances.some((balance) => balance.id === balanceId)) {
      return fail({ code: "not_found" })
    }
    if (loan.balances.length === 1) return fail({ code: "last_balance" })

    await tx.loanBalance.delete({ where: { id: balanceId } })
    return ok(true)
  })
}

// `previousFileKey` toujours nul : un document s'ajoute, il n'en remplace aucun.
export async function addLoanDocument(
  loanId: LoanId,
  file: File,
): Promise<
  DomainResult<{ id: LoanDocumentId; fileKey: string; previousFileKey: null }, LoanDocumentError>
> {
  // Hors transaction : un prêt disparu ne dépose rien. L'écriture le revérifie sous le verrou.
  const loan = await prisma.loan.findUnique({ where: { id: loanId }, select: { id: true } })
  if (!loan) return fail({ code: "not_found" })

  return putFinanceFile(
    file,
    LOAN_DOCUMENT_EXTENSIONS,
    loanDocumentKey,
    LOAN_ORPHAN_EVENT,
    (stored) =>
      writeOnLoan(loanId, async (tx) => {
        const written = await tx.loanDocument.create({
          data: { ...stored, loanId },
          select: { id: true },
        })
        return ok({
          id: loanDocumentIdSchema.parse(written.id),
          fileKey: stored.fileKey,
          previousFileKey: null,
        })
      }),
  )
}

export async function deleteLoanDocument(
  loanId: LoanId,
  documentId: LoanDocumentId,
): Promise<DomainResult<true, NotFound>> {
  const deleted = await writeOnLoan<{ fileKey: string }, NotFound>(loanId, async (tx) => {
    const document = await tx.loanDocument.findFirst({
      where: { id: documentId, loanId },
      select: { fileKey: true },
    })
    if (!document) return fail({ code: "not_found" })

    await tx.loanDocument.delete({ where: { id: documentId } })
    return ok(document)
  })
  if (!deleted.ok) return deleted

  await discardFinanceFiles([deleted.value.fileKey], LOAN_ORPHAN_EVENT)
  return ok(true)
}
