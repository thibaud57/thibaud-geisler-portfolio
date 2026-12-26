import "server-only"

import type { PlacementStatement, Prisma } from "@/generated/prisma/client"
import { placementReportKey } from "@/lib/asset-keys"
import { zonedToday } from "@/lib/date-time"
import { PLACEMENT_REPORT_EXTENSIONS } from "@/lib/finances/placement-files"
import { lacksPaymentDay, previousStatement, targetShareIssue } from "@/lib/finances/placements"
import {
  placementIdSchema,
  placementStatementIdSchema,
  type PlacementId,
  type PlacementStatementId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { PlacementInput, StatementInput } from "@/lib/schemas/placement"
import {
  type MissionFileError,
  type StoredMissionFile,
  withOptionalFile,
} from "@/server/missions/storage"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { refusingGoneCompany } from "./company-link"
import { discardFinanceFiles, putFinanceFile } from "./storage"

const PLACEMENT_ORPHAN_EVENT = "placement:orphan_file"

const withStoredPlacementReport = <T, E extends { code: string }>(
  file: File,
  write: (stored: StoredMissionFile) => Promise<DomainResult<T, E>>,
) =>
  putFinanceFile(
    file,
    PLACEMENT_REPORT_EXTENSIONS,
    placementReportKey,
    PLACEMENT_ORPHAN_EVENT,
    write,
  )

export type PlacementWriteError =
  | NotFound
  | StaleError
  | { code: "company_not_found" }
  | { code: "payment_day_missing" }
  | { code: "target_missing" }
  | { code: "target_not_allowed" }
  | { code: "statement_in_future" }
  | { code: "statement_date_taken" }
  | { code: "last_statement" }
  | { code: "paid_in_on_first" }
  | MissionFileError

type PlacementErrorOf<TCode extends PlacementWriteError["code"]> = Extract<
  PlacementWriteError,
  { code: TCode }
>

export type PlacementFormError = PlacementErrorOf<
  | "not_found"
  | "stale"
  | "company_not_found"
  | "payment_day_missing"
  | "target_missing"
  | "target_not_allowed"
>
export type StatementError = PlacementErrorOf<
  | "not_found"
  | "stale"
  | "statement_in_future"
  | "statement_date_taken"
  | "paid_in_on_first"
  | MissionFileError["code"]
>
export type StatementDeleteError = PlacementErrorOf<"not_found" | "last_statement">

export interface SavedStatement {
  readonly id: PlacementStatementId
  // Clé portée par le relevé après l'écriture.
  readonly fileKey: string | null
  readonly previousFileKey: string | null
}

interface LockedPlacement {
  readonly updatedAt: Date
  readonly statements: readonly (Omit<PlacementStatement, "id"> & {
    readonly id: PlacementStatementId
  })[]
}

// Le placement est le verrou et la version de ses relevés. `write` refuse avant sa première écriture : un refus est commité.
function writeOnPlacement<T, E extends { code: string }>(
  placementId: PlacementId,
  write: (tx: Prisma.TransactionClient, placement: LockedPlacement) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | NotFound>> {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Placement", placementId)
    const placement = await tx.placement.findUnique({
      where: { id: placementId },
      select: { updatedAt: true, statements: true },
    })
    if (!placement) return fail<NotFound>({ code: "not_found" })

    const statements = placement.statements.map((statement) => ({
      ...statement,
      id: placementStatementIdSchema.parse(statement.id),
    }))
    const written = await write(tx, { updatedAt: placement.updatedAt, statements })
    if (written.ok) {
      await tx.placement.update({ where: { id: placementId }, data: { updatedAt: new Date() } })
    }
    return written
  })
}

function inputRefusal(input: PlacementInput) {
  if (lacksPaymentDay(input)) return { code: "payment_day_missing" } as const
  const issue = targetShareIssue(input)
  return issue === null ? null : { code: issue }
}

export async function createPlacement(
  input: PlacementInput,
): Promise<DomainResult<{ id: PlacementId }, PlacementFormError>> {
  const refusal = inputRefusal(input)
  if (refusal) return fail(refusal)

  return refusingGoneCompany(async () => {
    const created = await prisma.placement.create({ data: input, select: { id: true } })
    return ok({ id: placementIdSchema.parse(created.id) })
  })
}

export function updatePlacement(
  id: PlacementId,
  input: PlacementInput,
  expectedVersion?: string,
): Promise<DomainResult<{ id: PlacementId }, PlacementFormError>> {
  return refusingGoneCompany(() =>
    writeOnPlacement<{ id: PlacementId }, PlacementFormError>(id, async (tx, placement) => {
      const version = checkRowVersion(placement, expectedVersion)
      if (!version.ok) return version
      const refusal = inputRefusal(input)
      if (refusal) return fail(refusal)

      await tx.placement.update({ where: { id }, data: input })
      return ok({ id })
    }),
  )
}

type PlacementDeletion<E extends { code: string }> = Promise<
  DomainResult<readonly string[], NotFound | E>
>

// La cascade emporte les relevés, pas les objets de leurs rapports : ils sont retirés ici, après le commit.
// Avec la version lue par l'appelant, la suppression est refusée quand le placement ou un relevé a changé depuis :
// un agent ne supprime pas une fiche qui vient de recevoir un rapport. Même règle pour `deleteStatement`.
export function deletePlacement(id: PlacementId): PlacementDeletion<never>
export function deletePlacement(
  id: PlacementId,
  expectedVersion: string,
): PlacementDeletion<StaleError>
export async function deletePlacement(
  id: PlacementId,
  expectedVersion?: string,
): PlacementDeletion<StaleError> {
  const deleted = await prisma.$transaction(async (tx): PlacementDeletion<StaleError> => {
    await lockRow(tx, "Placement", id)
    const placement = await tx.placement.findUnique({
      where: { id },
      select: { updatedAt: true, statements: { select: { fileKey: true } } },
    })
    const version = checkRowVersion(placement, expectedVersion)
    if (!version.ok) return version
    if (!placement) return fail({ code: "not_found" })

    await tx.placement.delete({ where: { id } })
    return ok(placement.statements.flatMap(({ fileKey }) => fileKey ?? []))
  })
  if (deleted.ok) await discardFinanceFiles(deleted.value, PLACEMENT_ORPHAN_EVENT)
  return deleted
}

// Un relevé ne change pas de placement : à la modification, celui de la saisie est ignoré.
async function statementPlacementId(
  statementId: PlacementStatementId | null,
  chosen: PlacementId,
): Promise<PlacementId | null> {
  if (statementId === null) {
    const placement = await prisma.placement.findUnique({
      where: { id: chosen },
      select: { id: true },
    })
    return placement && chosen
  }
  const statement = await prisma.placementStatement.findUnique({
    where: { id: statementId },
    select: { placementId: true },
  })
  return statement && placementIdSchema.parse(statement.placementId)
}

export async function saveStatement(
  statementId: PlacementStatementId | null,
  input: StatementInput,
  file: File | null,
  expectedVersion?: string,
  today: Date = zonedToday(new Date()),
): Promise<DomainResult<SavedStatement, StatementError>> {
  // Hors transaction : un placement disparu ne dépose rien. L'écriture le revérifie sous le verrou.
  const placementId = await statementPlacementId(statementId, input.placementId)
  if (placementId === null) return fail({ code: "not_found" })
  const { on, valueCents, paidInCents } = input

  const saved = await withOptionalFile(file, withStoredPlacementReport, (stored) =>
    writeOnPlacement<SavedStatement, StatementError>(placementId, async (tx, placement) => {
      const version = checkRowVersion(placement, expectedVersion)
      if (!version.ok) return version
      const edited =
        statementId === null
          ? null
          : placement.statements.find((statement) => statement.id === statementId)
      if (edited === undefined) return fail({ code: "not_found" })
      if (on > today) return fail({ code: "statement_in_future" })
      const others = placement.statements.filter((statement) => statement.id !== statementId)
      if (others.some((other) => other.on.getTime() === on.getTime())) {
        return fail({ code: "statement_date_taken" })
      }
      const first = previousStatement(placement.statements, on, statementId) === null
      // Un versé resté sur un relevé devenu premier se renvoie tel quel.
      if (first && paidInCents !== null && edited?.paidInCents !== paidInCents) {
        return fail({ code: "paid_in_on_first" })
      }

      const data = { on, valueCents, paidInCents, ...stored }
      const select = { id: true, fileKey: true } as const
      const written =
        statementId === null
          ? await tx.placementStatement.create({ data: { ...data, placementId }, select })
          : await tx.placementStatement.update({ where: { id: statementId }, data, select })
      return ok({
        id: placementStatementIdSchema.parse(written.id),
        fileKey: written.fileKey,
        previousFileKey: stored ? (edited?.fileKey ?? null) : null,
      })
    }),
  )
  if (!saved.ok) return saved

  // Après le commit seulement : un remplacement annulé garde son ancien rapport.
  const { previousFileKey } = saved.value
  if (previousFileKey !== null) {
    await discardFinanceFiles([previousFileKey], PLACEMENT_ORPHAN_EVENT)
  }
  return saved
}

type StatementDeletion<E extends { code: string }> = Promise<
  DomainResult<true, StatementDeleteError | E>
>

export function deleteStatement(
  placementId: PlacementId,
  statementId: PlacementStatementId,
): StatementDeletion<never>
export function deleteStatement(
  placementId: PlacementId,
  statementId: PlacementStatementId,
  expectedVersion: string,
): StatementDeletion<StaleError>
export async function deleteStatement(
  placementId: PlacementId,
  statementId: PlacementStatementId,
  expectedVersion?: string,
): StatementDeletion<StaleError> {
  const deleted = await writeOnPlacement<
    { fileKey: string | null },
    StatementDeleteError | StaleError
  >(placementId, async (tx, placement) => {
    const version = checkRowVersion(placement, expectedVersion)
    if (!version.ok) return version
    const statement = placement.statements.find(({ id }) => id === statementId)
    if (!statement) return fail({ code: "not_found" })
    if (placement.statements.length === 1) return fail({ code: "last_statement" })

    await tx.placementStatement.delete({ where: { id: statementId } })
    return ok({ fileKey: statement.fileKey })
  })
  if (!deleted.ok) return deleted

  const { fileKey } = deleted.value
  if (fileKey !== null) await discardFinanceFiles([fileKey], PLACEMENT_ORPHAN_EVENT)
  return ok(true)
}
