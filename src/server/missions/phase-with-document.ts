import "server-only"

import type { ContractDocumentId, MissionPhaseId, OpportunityId } from "@/lib/ids"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import type { ContractDocumentInput } from "@/lib/schemas/contract-document"
import type { MissionPhaseInput, PhaseFormInput } from "@/lib/schemas/mission-phase"
import { fail, ok, type DomainResult } from "@/server/result"

import {
  createContractDocument,
  deleteContractDocument,
  updateContractDocument,
  type ContractDocumentWriteError,
} from "./contract-documents"
import { createMissionPhase, updateMissionPhase, type MissionPhaseWriteError } from "./phases"

export type PhaseTarget =
  | { kind: "create"; opportunityId: OpportunityId }
  | { kind: "update"; id: MissionPhaseId; expectedVersion: string }

const COMPENSATION_EVENT = "contract_document:compensation_failed"

export type PhaseWithDocumentError = MissionPhaseWriteError | ContractDocumentWriteError

// Le `not_found` d'une pièce disparue ne se confond pas avec celui de la phase.
function documentFailure(error: ContractDocumentWriteError): PhaseWithDocumentError {
  return error.code === "not_found" ? { code: "document_not_found" } : error
}

const persistPhase = (
  target: PhaseTarget,
  phase: PhaseFormInput["phase"],
  documentId: ContractDocumentId | null,
): Promise<DomainResult<{ id: MissionPhaseId }, MissionPhaseWriteError>> => {
  const input: MissionPhaseInput = { ...phase, documentId }
  return target.kind === "create"
    ? createMissionPhase(target.opportunityId, input)
    : updateMissionPhase(target.id, input, target.expectedVersion)
}

const sameFields = (stored: ContractDocumentInput, submitted: ContractDocumentInput): boolean =>
  stored.kind === submitted.kind &&
  stored.reference === submitted.reference &&
  stored.signedAt?.getTime() === submitted.signedAt?.getTime()

// Une pièce d'un autre cocontractant se refuse avant toute écriture : la modifier d'abord la changerait sans que la phase l'accepte.
async function writeExistingDocument(
  id: ContractDocumentId,
  contractorId: PhaseFormInput["phase"]["contractorId"],
  fields: ContractDocumentInput,
  version: string,
  file: File | null,
): Promise<DomainResult<true, PhaseWithDocumentError>> {
  const stored = await prisma.contractDocument.findUnique({
    where: { id },
    select: { companyId: true, kind: true, reference: true, signedAt: true },
  })
  if (!stored) return fail({ code: "document_not_found" })
  if (stored.companyId !== contractorId) return fail({ code: "document_other_contractor" })
  if (file === null && sameFields(stored, fields)) return ok(true)

  const updated = await updateContractDocument(id, fields, file, version)
  return updated.ok ? ok(true) : fail(documentFailure(updated.error))
}

// La compensation ne masque jamais la cause d'origine : son propre échec laisse une pièce orpheline, il se signale sans se propager.
async function discardCreatedDocument(documentId: ContractDocumentId): Promise<void> {
  try {
    const deleted = await deleteContractDocument(documentId)
    if (!deleted.ok && deleted.error.code !== "not_found") {
      logger.warn({ event: COMPENSATION_EVENT, documentId, code: deleted.error.code })
    }
  } catch (err) {
    logger.warn({ err, event: COMPENSATION_EVENT, documentId })
  }
}

async function createdDocumentThenPhase(
  target: PhaseTarget,
  phase: PhaseFormInput["phase"],
  fields: ContractDocumentInput,
  file: File | null,
): Promise<DomainResult<{ id: MissionPhaseId }, PhaseWithDocumentError>> {
  const created = await createContractDocument(phase.contractorId, fields, file)
  if (!created.ok) return fail(documentFailure(created.error))

  const { id: documentId } = created.value
  // La pièce n'existe que pour cette phase : refusée ou en erreur, la phase ne la laisse pas orpheline.
  const written = await persistPhase(target, phase, documentId).catch(async (err: unknown) => {
    await discardCreatedDocument(documentId)
    throw err
  })
  if (!written.ok) await discardCreatedDocument(documentId)
  return written
}

export async function savePhaseWithDocument(
  target: PhaseTarget,
  input: PhaseFormInput,
  file: File | null,
): Promise<DomainResult<{ id: MissionPhaseId }, PhaseWithDocumentError>> {
  const { phase, document } = input

  switch (document.mode) {
    case "none":
      return persistPhase(target, phase, null)
    case "new":
      return createdDocumentThenPhase(target, phase, document.fields, file)
    case "existing": {
      const written = await writeExistingDocument(
        document.id,
        phase.contractorId,
        document.fields,
        document.version,
        file,
      )
      return written.ok ? persistPhase(target, phase, document.id) : written
    }
  }
}
