import "server-only"

import type { Prisma, WorkstreamStatus } from "@/generated/prisma/client"
import {
  opportunityIdSchema,
  workstreamIdSchema,
  type OpportunityId,
  type WorkstreamId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { WorkstreamInput } from "@/lib/schemas/workstream"
import {
  resolveDetailsSection,
  type DetailsSection,
  type DetailsSectionError,
} from "@/server/crm/details-section"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { lockAcceptedOpportunity, type OpportunityRefusal } from "./locks"
import { writeLinkChanges, type LinkChanges } from "./workstream-links"

// Ce que rend la fiche du chantier : les erreurs de section des détails ne concernent que leur remplacement.
export type WorkstreamWriteError = OpportunityRefusal | StaleError

export type WorkstreamError = WorkstreamWriteError | DetailsSectionError

type WorkstreamResult<T> = Promise<DomainResult<T, WorkstreamError>>
type WriteResult<T> = Promise<DomainResult<T, WorkstreamWriteError>>

export async function createWorkstream(
  opportunityId: OpportunityId,
  input: WorkstreamInput,
  today: Date,
  links?: LinkChanges,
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
    const id = workstreamIdSchema.parse(created.id)
    if (links) await writeLinkChanges(tx, id, opportunityId, links)
    return ok({ id })
  })
}

export async function updateWorkstream(
  id: WorkstreamId,
  patch: Partial<WorkstreamInput>,
  expectedVersion?: string,
  links?: LinkChanges,
): WriteResult<{ id: WorkstreamId }> {
  return prisma.$transaction(async (tx): WriteResult<{ id: WorkstreamId }> => {
    await lockRow(tx, "Workstream", id)
    const stored = await tx.workstream.findUnique({
      where: { id },
      select: { updatedAt: true, opportunityId: true },
    })
    if (!stored) return fail({ code: "not_found" })

    const version = checkRowVersion(stored, expectedVersion)
    if (!version.ok) return version

    // Le patch est déjà parsé : absent, un champ reste inchangé, `null` efface (le gabarit ne se repose qu'à la création).
    await tx.workstream.update({ where: { id }, data: patch })
    if (links) {
      await writeLinkChanges(tx, id, opportunityIdSchema.parse(stored.opportunityId), links)
    }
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

// Rend les chantiers liés : leurs liens partent avec lui.
export async function deleteWorkstream(
  id: WorkstreamId,
): Promise<DomainResult<{ linkedWorkstreamIds: readonly string[] }, NotFound>> {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Workstream", id)
    const stored = await tx.workstream.findUnique({ where: { id }, select: { id: true } })
    if (!stored) return fail({ code: "not_found" })

    // Relus avant la suppression, qui emporte les liens.
    const links = await tx.workstreamLink.findMany({
      where: { OR: [{ aId: id }, { bId: id }] },
      select: { aId: true, bId: true },
    })
    await tx.workstream.delete({ where: { id } })
    return ok({
      linkedWorkstreamIds: links.map((link) => (link.aId === id ? link.bId : link.aId)),
    })
  })
}
