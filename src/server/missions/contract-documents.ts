import "server-only"

import { contractDocumentKey } from "@/lib/asset-keys"
import { contractDocumentIdSchema, type CompanyId, type ContractDocumentId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { ContractDocumentInput } from "@/lib/schemas/contract-document"
import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

import {
  discardMissionFile,
  withStoredMissionFile,
  type MissionFileError,
  type StoredMissionFile,
} from "./storage"

// Erreurs d'une écriture (création ou modification) ; la suppression y ajoute son refus.
export type ContractDocumentWriteError =
  { code: "company_not_found" } | { code: "not_found" } | StaleError | MissionFileError

export type ContractDocumentError = ContractDocumentWriteError | { code: "document_in_use" }

const ORPHAN_EVENT = "contract_document:orphan_file"

const discardFile = (fileKey: string) => discardMissionFile(fileKey, ORPHAN_EVENT)

// Une pièce sans fichier (bon de commande de plateforme) n'a rien à déposer.
function withStoredFile<T, E extends { code: string }>(
  file: File | null,
  write: (stored: StoredMissionFile | null) => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | MissionFileError>> {
  return file === null
    ? write(null)
    : withStoredMissionFile(file, contractDocumentKey, ORPHAN_EVENT, write)
}

export function createContractDocument(
  companyId: CompanyId,
  input: ContractDocumentInput,
  file: File | null,
): Promise<DomainResult<{ id: ContractDocumentId }, ContractDocumentWriteError>> {
  return withStoredFile(file, async (stored) => {
    try {
      const created = await prisma.contractDocument.create({
        data: { ...input, ...stored, companyId },
        select: { id: true },
      })
      return ok({ id: contractDocumentIdSchema.parse(created.id) })
    } catch (err) {
      // Clé étrangère en `<Table>_<col>_fkey` : seule l'entreprise disparue la viole ici.
      if (isPrismaError(err, "P2003") && violatedConstraint(err)?.includes("companyId")) {
        return fail({ code: "company_not_found" as const })
      }
      throw err
    }
  })
}

export async function updateContractDocument(
  id: ContractDocumentId,
  input: ContractDocumentInput,
  file: File | null,
  expectedVersion: string,
): Promise<DomainResult<{ id: ContractDocumentId }, ContractDocumentWriteError>> {
  const result = await withStoredFile(file, (stored) =>
    prisma.$transaction(
      async (
        tx,
      ): Promise<DomainResult<{ previousFileKey: string | null }, ContractDocumentWriteError>> => {
        await lockRow(tx, "ContractDocument", id)
        const current = await tx.contractDocument.findUnique({
          where: { id },
          select: { updatedAt: true, fileKey: true },
        })
        const version = checkRowVersion(current, expectedVersion)
        if (!version.ok) return version
        if (!current) return fail({ code: "not_found" })

        await tx.contractDocument.update({ where: { id }, data: { ...input, ...stored } })
        return ok({ previousFileKey: current.fileKey })
      },
    ),
  )
  if (!result.ok) return result

  // Après le commit seulement : un remplacement annulé garde son ancien fichier.
  const { previousFileKey } = result.value
  if (file !== null && previousFileKey !== null) await discardFile(previousFileKey)
  return ok({ id })
}

// Le fichier d'une pièce existante, sans version : l'écriture d'un agent gagne sur la précédente, comme les autres écritures de ses outils.
export async function attachContractDocumentFile(
  id: ContractDocumentId,
  file: File,
): Promise<
  DomainResult<true, Extract<ContractDocumentError, { code: "not_found" }> | MissionFileError>
> {
  // Une pièce déjà disparue ne dépose rien : ni lecture du fichier ni objet écrit.
  const existing = await prisma.contractDocument.findUnique({ where: { id }, select: { id: true } })
  if (!existing) return fail({ code: "not_found" })

  const result = await withStoredMissionFile(file, contractDocumentKey, ORPHAN_EVENT, (stored) =>
    prisma.$transaction(
      async (
        tx,
      ): Promise<DomainResult<{ previousFileKey: string | null }, { code: "not_found" }>> => {
        await lockRow(tx, "ContractDocument", id)
        const current = await tx.contractDocument.findUnique({
          where: { id },
          select: { fileKey: true },
        })
        if (!current) return fail({ code: "not_found" })

        await tx.contractDocument.update({ where: { id }, data: stored })
        return ok({ previousFileKey: current.fileKey })
      },
    ),
  )
  if (!result.ok) return result

  // Après le commit seulement : un remplacement annulé garde son ancien fichier.
  const { previousFileKey } = result.value
  if (previousFileKey !== null) await discardFile(previousFileKey)
  return ok(true)
}

export async function deleteContractDocument(
  id: ContractDocumentId,
): Promise<
  DomainResult<true, Extract<ContractDocumentError, { code: "not_found" | "document_in_use" }>>
> {
  try {
    const deleted = await prisma.contractDocument.delete({
      where: { id },
      select: { fileKey: true },
    })
    if (deleted.fileKey !== null) await discardFile(deleted.fileKey)
    return ok(true)
  } catch (err) {
    if (isPrismaError(err, "P2025")) return fail({ code: "not_found" })
    // Une phase qui s'appuie sur la pièce la retient (`onDelete: Restrict`).
    if (isPrismaError(err, "P2003")) return fail({ code: "document_in_use" })
    throw err
  }
}
