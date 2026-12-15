import "server-only"
import { cacheLife, cacheTag } from "next/cache"
import type { Locale } from "next-intl"

import type { Prisma, Tag } from "@/generated/prisma/client"
import { localizeTag, type LocalizedTag } from "@/i18n/localize-content"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import { withVersion } from "@/lib/record-version"
import { recordFromKeys } from "@/lib/record-from-keys"
import { KIND_ORDER, type TagCountByKind } from "@/lib/tags"

export const TAG_LOGO_SELECT = {
  slug: true,
  nameFr: true,
  nameEn: true,
  icon: true,
} as const satisfies Prisma.TagSelect

export type TagLogo = Prisma.TagGetPayload<{ select: typeof TAG_LOGO_SELECT }>

export async function findAllTags(locale: Locale): Promise<LocalizedTag<Tag>[]> {
  "use cache"
  cacheLife("hours")
  cacheTag("tags")
  const tags = await prisma.tag.findMany({
    orderBy: [{ displayOrder: "asc" }, { slug: "asc" }],
  })
  return tags.map((tag) => localizeTag(tag, locale))
}

export async function findTagsBySlugs(params: {
  slugs: readonly string[]
  locale: Locale
}): Promise<LocalizedTag<TagLogo>[]> {
  "use cache"
  cacheLife("hours")
  cacheTag("tags")

  const tags = await prisma.tag.findMany({
    where: { slug: { in: [...params.slugs] } },
    select: TAG_LOGO_SELECT,
  })

  if (tags.length !== params.slugs.length) {
    const found = new Set(tags.map((t) => t.slug))
    const missing = params.slugs.filter((s) => !found.has(s))
    logger.warn({ event: "tags:missing_slugs", missing })
  }

  const bySlug = new Map(tags.map((t) => [t.slug, t]))
  return params.slugs.flatMap((slug) => {
    const tag = bySlug.get(slug)
    return tag ? [localizeTag(tag, params.locale)] : []
  })
}

const ADMIN_TAG_INCLUDE = {
  _count: { select: { projects: true } },
} as const satisfies Prisma.TagInclude

// `version` : le formulaire la relit à l'ouverture pour refuser un enregistrement obsolète.
export type AdminTag = Prisma.TagGetPayload<{ include: typeof ADMIN_TAG_INCLUDE }> & {
  version: string
}

// Sans 'use cache', contrairement à findAllTags : l'administration doit lire la base juste après
// ses propres mutations, là où la requête publique servirait un instantané antérieur.
export async function findAllTagsForAdmin(): Promise<AdminTag[]> {
  const rows = await prisma.tag.findMany({
    orderBy: [{ displayOrder: "asc" }, { slug: "asc" }],
    include: ADMIN_TAG_INCLUDE,
  })
  return rows.map(withVersion)
}

// 'use cache' ici (contrairement à findAllTagsForAdmin) : sert uniquement à pré-remplir le champ
// Ordre du bouton "Nouveau tag", rendu dans l'en-tête hors de la frontière <Suspense> de la page.
// Read-your-writes préservé malgré le cache : invalidateTagCaches() appelle updateCacheTag("tags")
// après chaque mutation de tag.
export async function countTagsByKind(): Promise<TagCountByKind> {
  "use cache"
  cacheLife("hours")
  cacheTag("tags")

  const grouped = await prisma.tag.groupBy({ by: ["kind"], _count: { _all: true } })
  const countByKind = new Map(grouped.map((entry) => [entry.kind, entry._count._all]))
  return recordFromKeys(KIND_ORDER, (kind) => countByKind.get(kind) ?? 0)
}

// Lectures de l'outil MCP : sans 'use cache', l'agent relit la base juste après ses écritures.
export function findTagSearchRows() {
  return prisma.tag.findMany({
    select: { id: true, slug: true, nameFr: true, nameEn: true },
  })
}

const TAG_TOOL_SELECT = {
  id: true,
  slug: true,
  nameFr: true,
  nameEn: true,
  kind: true,
  icon: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.TagSelect

export function findTagForTool(id: string) {
  return prisma.tag.findUnique({
    where: { id },
    select: {
      ...TAG_TOOL_SELECT,
      projects: {
        select: { project: { select: { id: true, slug: true, titleFr: true, status: true } } },
        orderBy: { project: { slug: "asc" } },
      },
    },
  })
}

// Lecture étroite de la suppression : le nom suffit à comparer le libellé.
export function findTagName(id: string) {
  return prisma.tag.findUnique({ where: { id }, select: { nameFr: true } })
}

// Non paginé : l'ordre de l'admin (catégories puis ordre d'affichage) ne s'écrit pas en `orderBy` Prisma.
export function findTagsForTool(where: Prisma.TagWhereInput) {
  return prisma.tag.findMany({
    where,
    select: { ...TAG_TOOL_SELECT, displayOrder: true },
  })
}
