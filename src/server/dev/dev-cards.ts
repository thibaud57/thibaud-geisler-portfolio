import "server-only"

import type { DevCardOrigin, DevCardStatus, Prisma } from "@/generated/prisma/client"
import { isEngagingRun } from "@/lib/dev/card-runs"
import { isUnstartedDevCard, UNSTARTED_DEV_CARD_STATUSES } from "@/lib/dev/dev-cards"
import { devCardIdSchema, devProjectIdSchema, type DevCardId, type DevProjectId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { DevCardInput } from "@/lib/schemas/dev-card"
import { LATEST_DEV_RUN } from "@/server/queries/dev-cards"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

type PlacementError = { code: "project_not_found" } | { code: "subproject_taken"; number: number }

export type DevCardWriteError =
  | NotFound
  | StaleError
  | PlacementError
  | { code: "run_not_settled" }
  | { code: "open_pull_request" }

export type DevCardRemovalError = NotFound | { code: "run_not_settled" }

export type DevCardDeleteError =
  | NotFound
  | { code: "started"; status: DevCardStatus }
  | { code: "has_run" }
  | { code: "has_pull_request" }

type CardBinding = Pick<DevCardInput, "projectId" | "subproject" | "sentryIssue">

// Ce qui désigne la spec d'une carte, puis ce qui désigne son travail : une issue Sentry n'a pas de spec.
const SPEC_FIELDS = ["projectId", "subproject"] as const
const WORK_FIELDS = [...SPEC_FIELDS, "sentryIssue"] as const

const changes = (
  patch: Partial<DevCardInput>,
  current: Readonly<Record<keyof CardBinding, string | null>>,
  fields: readonly (keyof CardBinding)[],
): boolean => fields.some((field) => patch[field] !== undefined && patch[field] !== current[field])

// Un échec qu'un run plus récent recouvre ne repart plus : seul le dernier run engage la carte.
async function isEngaged(tx: Prisma.TransactionClient, cardId: DevCardId): Promise<boolean> {
  const latest = await tx.devCardRun.findFirst({
    where: { cardId, ...LATEST_DEV_RUN.where },
    orderBy: LATEST_DEV_RUN.orderBy,
    select: { status: true },
  })
  return isEngagingRun(latest)
}

/**
 * Verrouille le projet d'une carte, celui qu'elle vise, puis la carte : l'ordre de toute écriture qui tient les
 * deux, celle d'une pull request comprise.
 */
export async function lockDevCard(
  tx: Prisma.TransactionClient,
  id: DevCardId,
  targetProjectId?: DevProjectId,
): Promise<void> {
  const card = await tx.devCard.findUnique({ where: { id }, select: { projectId: true } })
  const projectIds = new Set([card?.projectId, targetProjectId].filter((p) => p !== undefined))
  for (const projectId of [...projectIds].toSorted()) await lockRow(tx, "DevProject", projectId)
  await lockRow(tx, "DevCard", id)
}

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
      await lockDevCard(tx, id, patch.projectId)
      const current = await tx.devCard.findUnique({
        where: { id },
        select: {
          projectId: true,
          subproject: true,
          sentryIssue: true,
          pullRequest: { select: { state: true } },
          updatedAt: true,
        },
      })
      const version = checkRowVersion(current, expectedVersion)
      if (!version.ok) return version
      if (current === null) return fail({ code: "not_found" })
      // Les runs d'une carte, leurs branches et sa pull request restent ceux du dépôt et de la référence d'origine.
      const rebound = changes(patch, current, WORK_FIELDS)
      if (rebound) {
        if (await isEngaged(tx, id)) return fail({ code: "run_not_settled" })
        if (current.pullRequest?.state === "OPEN") return fail({ code: "open_pull_request" })
      }

      if (patch.projectId !== undefined || patch.subproject !== undefined) {
        const projectId = patch.projectId ?? devProjectIdSchema.parse(current.projectId)
        const subproject = patch.subproject === undefined ? current.subproject : patch.subproject
        const refused = await placementError(tx, projectId, subproject, id)
        if (refused) return fail(refused)
      }

      // Sa pull request, close, reste celle de l'ancienne référence : rouverte, elle déplacerait encore la carte.
      // La session qui a écrit sa spec aussi : ses liens, son attente du merge et sa place dans « Résultat ».
      const data = {
        ...patch,
        ...(rebound && { pullRequestId: null }),
        ...(changes(patch, current, SPEC_FIELDS) && { specSessionId: null }),
      }
      await tx.devCard.update({ where: { id }, data })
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

export function deleteDevCard(
  id: DevCardId,
): Promise<DomainResult<DevCardWritten, DevCardRemovalError>> {
  return prisma.$transaction(
    async (tx): Promise<DomainResult<DevCardWritten, DevCardRemovalError>> => {
      await lockRow(tx, "DevCard", id)
      // Supprimée, sa carte ne permettrait plus d'abandonner le run depuis l'admin.
      if (await isEngaged(tx, id)) return fail({ code: "run_not_settled" })

      const { count } = await tx.devCard.deleteMany({ where: { id } })
      return count === 0 ? fail({ code: "not_found" }) : ok({ id })
    },
  )
}

// La suppression d'un agent, jugée sous le verrou : la carte a pu avancer ou recevoir un run depuis sa lecture.
export function deleteUnstartedDevCard(
  id: DevCardId,
): Promise<DomainResult<DevCardWritten, DevCardDeleteError>> {
  return prisma.$transaction(
    async (tx): Promise<DomainResult<DevCardWritten, DevCardDeleteError>> => {
      await lockRow(tx, "DevCard", id)
      const { count } = await tx.devCard.deleteMany({
        where: {
          id,
          status: { in: [...UNSTARTED_DEV_CARD_STATUSES] },
          runs: { none: {} },
          pullRequestId: null,
        },
      })
      if (count > 0) return ok({ id })

      const card = await tx.devCard.findUnique({
        where: { id },
        select: { status: true, pullRequestId: true },
      })
      if (card === null) return fail({ code: "not_found" })
      if (!isUnstartedDevCard(card.status)) return fail({ code: "started", status: card.status })
      return fail({ code: card.pullRequestId === null ? "has_run" : "has_pull_request" })
    },
  )
}
