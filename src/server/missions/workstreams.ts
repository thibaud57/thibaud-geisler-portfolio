import "server-only"

import type { Prisma, WorkstreamStatus } from "@/generated/prisma/client"
import { workstreamIdSchema, type OpportunityId, type WorkstreamId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { WorkstreamInput } from "@/lib/schemas/workstream"
import {
  resolveDetailsSection,
  type DetailsSection,
  type DetailsSectionError,
} from "@/server/crm/details-section"
import { checkRowVersion, lockRow, lockWorkstreamDeliverables } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { lockAcceptedOpportunity, type OpportunityRefusal } from "./locks"
import { discardDeliverableFile } from "./workstream-deliverables"

// Ce que rend la fiche du chantier : les erreurs de section des détails ne concernent que leur remplacement.
export type WorkstreamWriteError = OpportunityRefusal | StaleError

export type WorkstreamError = WorkstreamWriteError | DetailsSectionError

type WorkstreamResult<T> = Promise<DomainResult<T, WorkstreamError>>
type WriteResult<T> = Promise<DomainResult<T, WorkstreamWriteError>>

export async function createWorkstream(
  opportunityId: OpportunityId,
  input: WorkstreamInput,
  today: Date,
): WriteResult<{ id: WorkstreamId }> {
  return prisma.$transaction(async (tx): WriteResult<{ id: WorkstreamId }> => {
    const refusal = await lockAcceptedOpportunity(tx, opportunityId)
    if (refusal) return fail(refusal)

    const created = await tx.workstream.create({
      data: {
        ...input,
        takenOn: input.takenOn ?? today,
        opportunityId,
      },
      select: { id: true },
    })
    return ok({ id: workstreamIdSchema.parse(created.id) })
  })
}

export async function updateWorkstream(
  id: WorkstreamId,
  patch: Partial<WorkstreamInput>,
  expectedVersion?: string,
): WriteResult<{ id: WorkstreamId }> {
  return prisma.$transaction(async (tx): WriteResult<{ id: WorkstreamId }> => {
    await lockRow(tx, "Workstream", id)
    const stored = await tx.workstream.findUnique({ where: { id }, select: { updatedAt: true } })
    if (!stored) return fail({ code: "not_found" })

    const version = checkRowVersion(stored, expectedVersion)
    if (!version.ok) return version

    // Le patch est déjà parsé : absent, un champ reste inchangé, `null` efface (le gabarit ne se repose qu'à la création).
    await tx.workstream.update({ where: { id }, data: patch })
    return ok({ id })
  })
}

// Écriture d'un seul champ sous le verrou de la ligne : la lecture qui précède l'écriture ne change plus.
async function writeLocked<E extends { code: string }>(
  id: WorkstreamId,
  write: (tx: Prisma.TransactionClient) => Promise<E | null>,
): Promise<DomainResult<true, E>> {
  return prisma.$transaction(async (tx): Promise<DomainResult<true, E>> => {
    await lockRow(tx, "Workstream", id)
    const error = await write(tx)
    return error ? fail(error) : ok(true)
  })
}

export function setWorkstreamStatus(
  id: WorkstreamId,
  status: WorkstreamStatus,
): Promise<DomainResult<true, NotFound>> {
  return writeLocked<NotFound>(id, async (tx) => {
    const { count } = await tx.workstream.updateMany({ where: { id }, data: { status } })
    return count === 0 ? { code: "not_found" } : null
  })
}

export function replaceWorkstreamDetailsSection(
  id: WorkstreamId,
  section: DetailsSection,
): WorkstreamResult<true> {
  return writeLocked<NotFound | DetailsSectionError>(id, async (tx) => {
    const stored = await tx.workstream.findUnique({ where: { id }, select: { details: true } })
    if (!stored) return { code: "not_found" }

    const resolved = resolveDetailsSection(stored.details, section)
    if (!resolved.ok) return resolved.error

    await tx.workstream.update({ where: { id }, data: { details: resolved.value } })
    return null
  })
}

interface DeletedWorkstream {
  readonly linkedWorkstreamIds: readonly string[]
  readonly removedFiles: readonly string[]
}

// Rend ce que la suppression emporte : les chantiers liés (leurs liens partent avec lui) et les clés des fichiers de ses livrables.
export async function deleteWorkstream(
  id: WorkstreamId,
): Promise<DomainResult<DeletedWorkstream, NotFound>> {
  const result = await prisma.$transaction(
    async (tx): Promise<DomainResult<DeletedWorkstream, NotFound>> => {
      await lockRow(tx, "Workstream", id)
      const stored = await tx.workstream.findUnique({ where: { id }, select: { id: true } })
      if (!stored) return fail({ code: "not_found" })

      // Relues sous le verrou des livrables, avant la suppression : la cascade emporte les livrables, leurs clés et les liens avec.
      await lockWorkstreamDeliverables(tx, id)
      const [files, links] = await Promise.all([
        tx.workstreamDeliverable.findMany({
          where: { workstreamId: id, fileKey: { not: null } },
          select: { fileKey: true },
        }),
        tx.workstreamLink.findMany({
          where: { OR: [{ aId: id }, { bId: id }] },
          select: { aId: true, bId: true },
        }),
      ])
      await tx.workstream.delete({ where: { id } })
      return ok({
        linkedWorkstreamIds: links.map((link) => (link.aId === id ? link.bId : link.aId)),
        removedFiles: files.flatMap((file) => (file.fileKey === null ? [] : [file.fileKey])),
      })
    },
  )
  if (!result.ok) return result

  // Après le commit : un objet retiré avant lui survivrait à une suppression annulée en base.
  await Promise.all(result.value.removedFiles.map(discardDeliverableFile))
  return result
}
