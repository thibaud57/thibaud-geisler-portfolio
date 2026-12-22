import "server-only"

import {
  workstreamOpenPointIdSchema,
  type WorkstreamId,
  type WorkstreamOpenPointId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { OpenPointInput, OpenPointUpdateInput } from "@/lib/schemas/workstream-items"
import { fail, type DomainResult, type NotFound } from "@/server/result"

import { createItem, writeItem, type WorkstreamItemError } from "./workstream-writes"

const openedInFuture = { code: "opened_in_future" } as const
type OpenedInFuture = typeof openedInFuture

export type OpenPointError = WorkstreamItemError | OpenedInFuture

type OpenPointResult<T> = Promise<DomainResult<T, OpenPointError>>
type OpenPointWriteResult = Promise<DomainResult<true, NotFound>>

// Le jour d'ouverture se compare au seul `today` fourni : aucune lecture de la ligne stockée.
function isFuture(openedOn: Date | undefined, today: Date): boolean {
  return openedOn !== undefined && openedOn.getTime() > today.getTime()
}

export async function addOpenPoint(
  workstreamId: WorkstreamId,
  input: OpenPointInput,
  today: Date,
): OpenPointResult<{ id: WorkstreamOpenPointId }> {
  if (isFuture(input.openedOn, today)) return fail(openedInFuture)
  return createItem(
    () =>
      prisma.workstreamOpenPoint.create({
        data: { text: input.text, openedOn: input.openedOn ?? today, workstreamId },
        select: { id: true },
      }),
    (raw) => workstreamOpenPointIdSchema.parse(raw),
  )
}

// Champ absent inchangé (`undefined` pour Prisma).
export async function updateOpenPoint(
  id: WorkstreamOpenPointId,
  patch: Partial<OpenPointUpdateInput>,
  today: Date,
): Promise<DomainResult<true, NotFound | OpenedInFuture>> {
  if (isFuture(patch.openedOn, today)) return fail(openedInFuture)
  return writeItem(() => prisma.workstreamOpenPoint.update({ where: { id }, data: patch }))
}

// Résoudre un point déjà résolu écrase sa date, et son texte s'il est fourni, sans lecture préalable.
export function resolveOpenPoint(
  id: WorkstreamOpenPointId,
  input: Pick<OpenPointUpdateInput, "resolution">,
  today: Date,
): OpenPointWriteResult {
  return writeItem(() =>
    prisma.workstreamOpenPoint.update({
      where: { id },
      data: { resolvedOn: today, resolution: input.resolution },
    }),
  )
}

// Les deux champs s'effacent dans le même `UPDATE` : le `CHECK` de la base refuse une résolution sur un point ouvert.
export function reopenOpenPoint(id: WorkstreamOpenPointId): OpenPointWriteResult {
  return writeItem(() =>
    prisma.workstreamOpenPoint.update({
      where: { id },
      data: { resolvedOn: null, resolution: null },
    }),
  )
}

export function deleteOpenPoint(id: WorkstreamOpenPointId): OpenPointWriteResult {
  return writeItem(() => prisma.workstreamOpenPoint.delete({ where: { id } }))
}
