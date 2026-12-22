import "server-only"

import { workstreamEpicIdSchema, type WorkstreamEpicId, type WorkstreamId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { EpicInput } from "@/lib/schemas/workstream-items"
import { isPrismaError } from "@/lib/server-utils"
import { fail, type DomainResult, type NotFound } from "@/server/result"

import { createItem, writeItem, type WorkstreamItemError } from "./workstream-writes"

interface NameTaken {
  code: "name_taken"
}

export type WorkstreamEpicError = WorkstreamItemError | NameTaken

// Seule unicité de la table : le nom dans son chantier, sans lui deux epics se confondraient au choix d'une tâche.
async function namedOnce<T, E extends { code: string }>(
  write: () => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | NameTaken>> {
  try {
    return await write()
  } catch (err) {
    if (isPrismaError(err, "P2002")) return fail({ code: "name_taken" })
    throw err
  }
}

export function addEpic(
  workstreamId: WorkstreamId,
  input: EpicInput,
): Promise<DomainResult<{ id: WorkstreamEpicId }, WorkstreamEpicError>> {
  return namedOnce(() =>
    createItem(
      () =>
        prisma.workstreamEpic.create({ data: { ...input, workstreamId }, select: { id: true } }),
      (raw) => workstreamEpicIdSchema.parse(raw),
    ),
  )
}

export function renameEpic(
  id: WorkstreamEpicId,
  patch: Partial<EpicInput>,
): Promise<DomainResult<true, NotFound | NameTaken>> {
  return namedOnce(() =>
    writeItem(() => prisma.workstreamEpic.update({ where: { id }, data: patch })),
  )
}

// Ses tâches restent dans le chantier, sans epic : la clé étrangère les détache.
export function deleteEpic(id: WorkstreamEpicId): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.workstreamEpic.delete({ where: { id } }))
}
