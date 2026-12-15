import "server-only"

import { revalidatePath } from "next/cache"

import type { Prisma, ProjectStatus, TagKind } from "@/generated/prisma/client"
import { ADMIN_TAGS_PATH } from "@/lib/admin/routes"
import { projectIdSchema, tagIdSchema, type ProjectId, type TagId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import {
  computeIdsAtPosition,
  currentOrdersOf,
  idsOf,
  removeId,
  renumberEntities,
  type CurrentOrders,
} from "@/lib/reorder"
import type { TagInput } from "@/lib/schemas/tag"
import { isPrismaError, isRowGone, isSlugTaken, rowExists } from "@/lib/server-utils"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult } from "@/server/result"

export type TagWriteData = Omit<TagInput, "displayOrder">

export type TagWriteError = { code: "slug_taken" } | { code: "not_found" }

export type TagPatch = Partial<TagWriteData>

export interface TagSummary {
  id: TagId
  slug: string
}

export interface TagCarrier {
  id: ProjectId
  slug: string
  titleFr: string
  status: ProjectStatus
}

export type TagDeleteError = { code: "not_found" } | { code: "tag_in_use"; projects: TagCarrier[] }

export interface DeletedTag {
  id: TagId
  slug: string
  nameFr: string
}

type TagWriteResult = DomainResult<TagSummary, TagWriteError>

const SUMMARY_SELECT = { id: true, slug: true } as const

// Les projets affichent leurs tags : les deux entrées de cache tombent ensemble.
export function invalidateTagCaches(invalidate: (tag: string) => void): void {
  invalidate("tags")
  invalidate("projects")
  revalidatePath(ADMIN_TAGS_PATH)
}

export async function findCategoryOrders(
  kind: TagKind,
  tagClient: Prisma.TransactionClient["tag"] = prisma.tag,
): Promise<CurrentOrders> {
  const tags = await tagClient.findMany({
    where: { kind },
    orderBy: { displayOrder: "asc" },
    select: { id: true, displayOrder: true },
  })
  return currentOrdersOf(tags)
}

export function renumberTags(
  tagClient: Prisma.TransactionClient["tag"],
  orderedIds: readonly string[],
  currentOrders: CurrentOrders,
  edited?: { id: string; data: TagPatch },
) {
  return renumberEntities(
    (id, data) => tagClient.update({ where: { id }, data }),
    orderedIds,
    currentOrders,
    edited,
  )
}

function placeInCategory(ids: readonly string[], id: string, position: number | undefined) {
  return position === undefined
    ? [...removeId(ids, id), id]
    : computeIdsAtPosition(ids, id, position)
}

// Le max plutôt que le compte : une catégorie avec un trou donnerait un ordre déjà pris.
async function nextDisplayOrder(tx: Prisma.TransactionClient, kind: TagKind): Promise<number> {
  const { _max } = await tx.tag.aggregate({ where: { kind }, _max: { displayOrder: true } })
  return (_max.displayOrder ?? 0) + 1
}

function toSummary(row: { id: string; slug: string }): TagSummary {
  return { id: tagIdSchema.parse(row.id), slug: row.slug }
}

export async function createTag(data: TagWriteData, position?: number): Promise<TagWriteResult> {
  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.tag.create({
        data: { ...data, displayOrder: await nextDisplayOrder(tx, data.kind) },
        select: SUMMARY_SELECT,
      })
      // Sans position, pas de renumérotation (cf. `writeUpdate`).
      if (position !== undefined) {
        const orders = await findCategoryOrders(data.kind, tx.tag)
        await Promise.all(
          renumberTags(tx.tag, computeIdsAtPosition(idsOf(orders), row.id, position), orders),
        )
      }
      return row
    })
    return ok(toSummary(created))
  } catch (err) {
    if (isSlugTaken(err)) return fail({ code: "slug_taken" })
    throw err
  }
}

async function writeUpdate(
  tx: Prisma.TransactionClient,
  id: TagId,
  patch: TagPatch,
  position: number | undefined,
  expectedVersion: string | undefined,
): Promise<DomainResult<TagSummary, TagWriteError | StaleError>> {
  await lockRow(tx, "Tag", id)
  const current = await tx.tag.findUnique({
    where: { id },
    select: { kind: true, slug: true, updatedAt: true },
  })
  const version = checkRowVersion(current, expectedVersion)
  if (!version.ok) return version
  if (!current) return fail({ code: "not_found" })

  const kind = patch.kind ?? current.kind
  const moved = kind !== current.kind

  if (!moved && position === undefined) {
    // Pas de renumérotation : elle bumperait `updatedAt` de tous les tags de la catégorie.
    await tx.tag.update({ where: { id }, data: patch })
  } else {
    if (moved) {
      const oldOrders = await findCategoryOrders(current.kind, tx.tag)
      await Promise.all(renumberTags(tx.tag, removeId(idsOf(oldOrders), id), oldOrders))
    }
    const orders = await findCategoryOrders(kind, tx.tag)
    await Promise.all(
      renumberTags(tx.tag, placeInCategory(idsOf(orders), id, position), orders, {
        id,
        data: patch,
      }),
    )
  }
  return ok({ id, slug: patch.slug ?? current.slug })
}

export function updateTag(
  id: TagId,
  patch: TagPatch,
  position?: number,
): Promise<DomainResult<TagSummary, TagWriteError>>
export function updateTag(
  id: TagId,
  patch: TagPatch,
  position: number | undefined,
  expectedVersion: string,
): Promise<DomainResult<TagSummary, TagWriteError | StaleError>>
export async function updateTag(
  id: TagId,
  patch: TagPatch,
  position?: number,
  expectedVersion?: string,
): Promise<DomainResult<TagSummary, TagWriteError | StaleError>> {
  try {
    return await prisma.$transaction((tx) => writeUpdate(tx, id, patch, position, expectedVersion))
  } catch (err) {
    if (isSlugTaken(err)) return fail({ code: "slug_taken" })
    if (await isRowGone(err, () => rowExists(prisma.tag, { id }))) {
      return fail({ code: "not_found" })
    }
    throw err
  }
}

async function findCarriers(tagId: TagId): Promise<TagCarrier[]> {
  const projects = await prisma.project.findMany({
    where: { tags: { some: { tagId } } },
    select: { id: true, slug: true, titleFr: true, status: true },
    orderBy: { slug: "asc" },
  })
  return projects.map((project) => ({ ...project, id: projectIdSchema.parse(project.id) }))
}

export async function deleteTag(id: TagId): Promise<DomainResult<DeletedTag, TagDeleteError>> {
  // Lecture avant la transaction : un tag porté est refusé sans rien écrire.
  const carriers = await findCarriers(id)
  if (carriers.length > 0) return fail({ code: "tag_in_use", projects: carriers })

  try {
    // Transaction interactive (et non un tableau) : si la suppression échoue (P2003), aucune renumérotation n'est tentée.
    const deleted = await prisma.$transaction(async (tx) => {
      const row = await tx.tag.delete({ where: { id } })
      const orders = await findCategoryOrders(row.kind, tx.tag)
      await Promise.all(renumberTags(tx.tag, idsOf(orders), orders))
      return row
    })
    return ok({ id, slug: deleted.slug, nameFr: deleted.nameFr })
  } catch (err) {
    // Un projet a pris le tag entre la lecture et la suppression : on rend les porteurs actuels.
    if (isPrismaError(err, "P2003")) {
      return fail({ code: "tag_in_use", projects: await findCarriers(id) })
    }
    if (await isRowGone(err, () => rowExists(prisma.tag, { id }))) {
      return fail({ code: "not_found" })
    }
    throw err
  }
}
