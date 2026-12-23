import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import {
  companyIdSchema,
  contractDocumentIdSchema,
  missionPhaseIdSchema,
  type CompanyId,
  type ContractDocumentId,
  type MissionPhaseId,
  type OpportunityId,
} from "@/lib/ids"
import { coversMonth, periodsOverlap, type PhasePeriod } from "@/lib/missions/phases"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { MissionPhaseInput } from "@/lib/schemas/mission-phase"
import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import { checkRowVersion } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

import { lockAcceptedOpportunity, lockOwnedRow, readOwnerOpportunityId } from "./locks"

export type MissionPhaseWriteError =
  | { code: "not_found" }
  | { code: "opportunity_not_accepted" }
  | { code: "contractor_not_found" }
  | { code: "document_not_found" }
  | { code: "document_other_contractor" }
  | { code: "phase_overlap" }
  | { code: "invalid_period" }
  | { code: "activity_reports_outside_period" }
  | StaleError

// Ce qui retient une phase : la clé étrangère `Restrict` de ses CRA et de ses factures.
export type MissionPhaseHeldCode = "has_activity_reports" | "has_invoices"

export type MissionPhaseDeleteError = { code: "not_found" } | { code: MissionPhaseHeldCode }

interface CheckedPhase extends PhasePeriod {
  readonly contractorId: CompanyId
  readonly documentId: ContractDocumentId | null
}

const hasInvertedPeriod = (period: PhasePeriod): boolean => period.endDate < period.startDate

// Clé étrangère en `<Table>_<col>_fkey` : le nom dit quelle fiche a disparu.
function missingRelation(err: unknown): MissionPhaseWriteError | null {
  if (!isPrismaError(err, "P2003")) return null

  const constraint = violatedConstraint(err)
  if (constraint?.includes("contractorId")) return { code: "contractor_not_found" }
  if (constraint?.includes("documentId")) return { code: "document_not_found" }
  return null
}

// Sous le verrou de l'opportunité : ses autres phases ne changent plus pendant le contrôle. Le cocontractant absent se lit à l'écriture, sur la clé étrangère.
async function refusalFor(
  tx: Prisma.TransactionClient,
  opportunityId: OpportunityId,
  phase: CheckedPhase,
  selfId?: MissionPhaseId,
): Promise<MissionPhaseWriteError | null> {
  if (hasInvertedPeriod(phase)) return { code: "invalid_period" }

  if (phase.documentId !== null) {
    const document = await tx.contractDocument.findUnique({
      where: { id: phase.documentId },
      select: { companyId: true },
    })
    if (!document) return { code: "document_not_found" }
    if (document.companyId !== phase.contractorId) return { code: "document_other_contractor" }
  }

  const siblings = await tx.missionPhase.findMany({
    where: { opportunityId, id: selfId === undefined ? undefined : { not: selfId } },
    select: { startDate: true, endDate: true },
  })
  return siblings.some((sibling) => periodsOverlap(sibling, phase))
    ? { code: "phase_overlap" }
    : null
}

export async function createMissionPhase(
  opportunityId: OpportunityId,
  input: MissionPhaseInput,
): Promise<DomainResult<{ id: MissionPhaseId }, MissionPhaseWriteError>> {
  if (hasInvertedPeriod(input)) return fail({ code: "invalid_period" })

  try {
    return await prisma.$transaction(
      async (tx): Promise<DomainResult<{ id: MissionPhaseId }, MissionPhaseWriteError>> => {
        const notAccepted = await lockAcceptedOpportunity(tx, opportunityId)
        if (notAccepted) return fail(notAccepted)

        const refusal = await refusalFor(tx, opportunityId, input)
        if (refusal) return fail(refusal)

        const created = await tx.missionPhase.create({
          data: { ...input, opportunityId },
          select: { id: true },
        })
        return ok({ id: missionPhaseIdSchema.parse(created.id) })
      },
    )
  } catch (err) {
    const missing = missingRelation(err)
    if (missing) return fail(missing)
    throw err
  }
}

export async function updateMissionPhase(
  id: MissionPhaseId,
  patch: Partial<MissionPhaseInput>,
  expectedVersion?: string,
): Promise<DomainResult<{ id: MissionPhaseId }, MissionPhaseWriteError>> {
  const opportunityId = await readOwnerOpportunityId("MissionPhase", id)
  if (!opportunityId) return fail({ code: "not_found" })

  try {
    return await prisma.$transaction(
      async (tx): Promise<DomainResult<{ id: MissionPhaseId }, MissionPhaseWriteError>> => {
        await lockOwnedRow(tx, opportunityId, "MissionPhase", id)
        const stored = await tx.missionPhase.findUnique({
          where: { id },
          select: {
            updatedAt: true,
            contractorId: true,
            startDate: true,
            endDate: true,
            documentId: true,
          },
        })
        const version = checkRowVersion(stored, expectedVersion)
        if (!version.ok) return version
        if (!stored) return fail({ code: "not_found" })

        // Le patch est déjà parsé : seules les règles qui portent sur la phase fusionnée se revérifient, pas le schéma.
        const merged: CheckedPhase = {
          contractorId: patch.contractorId ?? companyIdSchema.parse(stored.contractorId),
          startDate: patch.startDate ?? stored.startDate,
          endDate: patch.endDate ?? stored.endDate,
          documentId:
            patch.documentId !== undefined || stored.documentId === null
              ? (patch.documentId ?? null)
              : contractDocumentIdSchema.parse(stored.documentId),
        }
        const refusal = await refusalFor(tx, opportunityId, merged, id)
        if (refusal) return fail(refusal)

        const datesChanged = patch.startDate !== undefined || patch.endDate !== undefined
        if (datesChanged) {
          const reports = await tx.activityReport.findMany({
            where: { phaseId: id },
            select: { month: true },
          })
          if (reports.some((report) => !coversMonth(merged, report.month))) {
            return fail({ code: "activity_reports_outside_period" })
          }
        }

        await tx.missionPhase.update({ where: { id }, data: patch })
        return ok({ id })
      },
    )
  } catch (err) {
    const missing = missingRelation(err)
    if (missing) return fail(missing)
    throw err
  }
}

export async function deleteMissionPhase(
  id: MissionPhaseId,
): Promise<DomainResult<true, MissionPhaseDeleteError>> {
  try {
    await prisma.missionPhase.delete({ where: { id } })
    return ok(true)
  } catch (err) {
    if (isPrismaError(err, "P2025")) return fail({ code: "not_found" })
    // CRA et factures référencent une phase (`onDelete: Restrict`). La contrainte nommée suit l'ordre des triggers : les factures se comptent, et priment.
    if (isPrismaError(err, "P2003")) {
      const invoices = await prisma.invoice.count({ where: { phaseId: id } })
      return fail({ code: invoices > 0 ? "has_invoices" : "has_activity_reports" })
    }
    throw err
  }
}
