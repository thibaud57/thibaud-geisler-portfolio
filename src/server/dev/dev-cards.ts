import "server-only"

import type { DevCardOrigin, DevCardStatus, Prisma } from "@/generated/prisma/client"
import { UNSTARTED_DEV_CARD_STATUSES } from "@/lib/dev/dev-cards"
import { devCardIdSchema, devProjectIdSchema, type DevCardId, type DevProjectId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { DevCardInput } from "@/lib/schemas/dev-card"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

type PlacementError = { code: "project_not_found" } | { code: "subproject_taken"; number: number }

export type DevCardWriteError = NotFound | StaleError | PlacementError

export type DevCardDeleteError = NotFound | { code: "started"; status: DevCardStatus }

interface DevCardWritten {
  readonly id: DevCardId
}

interface DevCardCreated extends DevCardWritten {
  readonly number: number
}

// Sous le verrou du projet visé, qui sérialise ces écritures : la contrainte d'unicité n'a pas à trancher.
// `cardId` absent : création, toute carte qui porte la référence est une autre.
async function placementError(
  tx: Prisma.TransactionClient,
  projectId: DevProjectId,
  subproject: string | null,
  cardId?: DevCardId,
): Promise<PlacementError | null> {
  if ((await tx.devProject.count({ where: { id: projectId } })) === 0) {
    return { code: "project_not_found" }
  }
  if (subproject === null) return null

  const holder = await tx.devCard.findUnique({
    where: { projectId_subproject: { projectId, subproject } },
    select: { id: true, number: true },
  })
  return holder && holder.id !== cardId ? { code: "subproject_taken", number: holder.number } : null
}

/** La création dans la transaction de l'appelant, qui tient déjà le verrou du projet. */
export async function createDevCardIn(
  tx: Prisma.TransactionClient,
  input: DevCardInput,
  origin: DevCardOrigin,
): Promise<DomainResult<DevCardCreated, DevCardWriteError>> {
  const refused = await placementError(tx, input.projectId, input.subproject)
  if (refused) return fail(refused)

  const row = await tx.devCard.create({
    data: { ...input, origin },
    select: { id: true, number: true },
  })
  return ok({ id: devCardIdSchema.parse(row.id), number: row.number })
}

export function createDevCard(
  input: DevCardInput,
  origin: DevCardOrigin,
): Promise<DomainResult<DevCardCreated, DevCardWriteError>> {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "DevProject", input.projectId)
    return createDevCardIn(tx, input, origin)
  })
}

// Un champ absent reste inchangé.
export function updateDevCard(
  id: DevCardId,
  patch: Partial<DevCardInput>,
  expectedVersion?: string,
): Promise<DomainResult<DevCardWritten, DevCardWriteError>> {
  return prisma.$transaction(
    async (tx): Promise<DomainResult<DevCardWritten, DevCardWriteError>> => {
      await lockRow(tx, "DevCard", id)
      const current = await tx.devCard.findUnique({
        where: { id },
        select: { projectId: true, subproject: true, updatedAt: true },
      })
      const version = checkRowVersion(current, expectedVersion)
      if (!version.ok) return version
      if (current === null) return fail({ code: "not_found" })

      if (patch.projectId !== undefined || patch.subproject !== undefined) {
        const projectId = patch.projectId ?? devProjectIdSchema.parse(current.projectId)
        const subproject = patch.subproject === undefined ? current.subproject : patch.subproject
        await lockRow(tx, "DevProject", projectId)
        const refused = await placementError(tx, projectId, subproject, id)
        if (refused) return fail(refused)
      }

      await tx.devCard.update({ where: { id }, data: patch })
      return ok({ id })
    },
  )
}

// Le glisser du board : le statut seul, sans version de formulaire.
export async function setDevCardStatus(
  id: DevCardId,
  status: DevCardStatus,
): Promise<DomainResult<DevCardWritten, NotFound>> {
  const { count } = await prisma.devCard.updateMany({ where: { id }, data: { status } })
  return count === 0 ? fail({ code: "not_found" }) : ok({ id })
}

export async function deleteDevCard(
  id: DevCardId,
): Promise<DomainResult<DevCardWritten, NotFound>> {
  const { count } = await prisma.devCard.deleteMany({ where: { id } })
  return count === 0 ? fail({ code: "not_found" }) : ok({ id })
}

// La suppression d'un agent : le statut se juge dans la même instruction, la carte ayant pu avancer depuis sa lecture.
export async function deleteUnstartedDevCard(
  id: DevCardId,
): Promise<DomainResult<DevCardWritten, DevCardDeleteError>> {
  const { count } = await prisma.devCard.deleteMany({
    where: { id, status: { in: [...UNSTARTED_DEV_CARD_STATUSES] } },
  })
  if (count > 0) return ok({ id })

  const card = await prisma.devCard.findUnique({ where: { id }, select: { status: true } })
  return fail(card ? { code: "started", status: card.status } : { code: "not_found" })
}
