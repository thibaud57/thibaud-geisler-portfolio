import { beforeEach, describe, expect, it } from "vitest"

import type { TagKind } from "@/generated/prisma/client"
import { tagIdSchema } from "@/lib/ids"
import { constraintViolation } from "@/testing/matchers"
import {
  createProject,
  prisma,
  resetDatabase,
  seedTag,
  sequence,
  slugsAndOrders,
  storedRecordVersion,
  stubNextTransactionCall,
  tagIdOf,
} from "@/testing/prisma"

import { createTag, deleteTag, updateTag, type TagWriteData } from "./tags"

function tagData(overrides: Partial<TagWriteData> = {}): TagWriteData {
  return {
    slug: "react",
    nameFr: "React",
    nameEn: "React",
    kind: "FRAMEWORK",
    icon: null,
    ...overrides,
  }
}

async function seedCategory(kind: TagKind, slugs: readonly string[]): Promise<void> {
  for (const [index, slug] of slugs.entries())
    await seedTag({ slug, kind, displayOrder: index + 1 })
}

async function categorySlugs(kind: TagKind) {
  return slugsAndOrders(
    await prisma.tag.findMany({ where: { kind }, orderBy: { displayOrder: "asc" } }),
  )
}

const UNKNOWN_ID = tagIdSchema.parse("missing-tag")

beforeEach(async () => {
  await resetDatabase(["Project", "ProjectTag", "Tag"])
})

describe("createTag", () => {
  it("creates a tag at the end of its category without a position", async () => {
    await seedCategory("FRAMEWORK", ["next", "vue"])

    const result = await createTag(tagData({ slug: "svelte" }))

    expect(result.ok).toBe(true)
    expect(await categorySlugs("FRAMEWORK")).toEqual({
      slugs: ["next", "vue", "svelte"],
      orders: sequence(3),
    })
  })

  it("leaves the other tags of the category untouched without a position", async () => {
    const next = await seedTag({ slug: "next", displayOrder: 1 })
    const vue = await seedTag({ slug: "vue", displayOrder: 2 })

    await createTag(tagData({ slug: "svelte" }))

    const others = await prisma.tag.findMany({
      where: { id: { in: [next.id, vue.id] } },
      orderBy: { displayOrder: "asc" },
    })
    expect(others.map((tag) => tag.updatedAt)).toEqual([next.updatedAt, vue.updatedAt])
  })

  it("takes the order after the highest of a category with a gap without a position", async () => {
    await seedTag({ slug: "next", displayOrder: 1 })
    await seedTag({ slug: "nuxt", displayOrder: 3 })

    await createTag(tagData({ slug: "svelte" }))

    expect(await categorySlugs("FRAMEWORK")).toEqual({
      slugs: ["next", "nuxt", "svelte"],
      orders: [1, 3, 4],
    })
  })

  it("creates a tag at the given position and renumbers the category", async () => {
    await seedCategory("FRAMEWORK", ["next", "vue", "nuxt"])

    const result = await createTag(tagData({ slug: "svelte" }), 2)

    expect(result).toMatchObject({ ok: true, value: { slug: "svelte" } })
    expect(await categorySlugs("FRAMEWORK")).toEqual({
      slugs: ["next", "svelte", "vue", "nuxt"],
      orders: sequence(4),
    })
  })
})

describe("updateTag", () => {
  it("moves a tag to the end of its new category and closes the gap in the old one", async () => {
    await seedTag({ slug: "next", displayOrder: 1 })
    const vue = tagIdOf(await seedTag({ slug: "vue", displayOrder: 2 }))
    await seedTag({ slug: "nuxt", displayOrder: 3 })
    await seedCategory("LANGUAGE", ["typescript", "python"])

    const result = await updateTag(vue, { kind: "LANGUAGE" })

    expect(result).toMatchObject({ ok: true, value: { id: vue, slug: "vue" } })
    expect(await categorySlugs("FRAMEWORK")).toEqual({
      slugs: ["next", "nuxt"],
      orders: sequence(2),
    })
    expect(await categorySlugs("LANGUAGE")).toEqual({
      slugs: ["typescript", "python", "vue"],
      orders: sequence(3),
    })
  })

  it("keeps the position of a tag whose patch repeats its current category", async () => {
    await seedTag({ slug: "next", displayOrder: 1 })
    const vue = tagIdOf(await seedTag({ slug: "vue", displayOrder: 2 }))
    await seedTag({ slug: "nuxt", displayOrder: 3 })

    await updateTag(vue, { kind: "FRAMEWORK", nameFr: "Vue.js" })

    expect(await categorySlugs("FRAMEWORK")).toEqual({
      slugs: ["next", "vue", "nuxt"],
      orders: sequence(3),
    })
    expect((await prisma.tag.findUniqueOrThrow({ where: { id: vue } })).nameFr).toBe("Vue.js")
  })

  it("moves a tag within its category to the given position", async () => {
    await seedCategory("FRAMEWORK", ["next", "vue"])
    const nuxt = tagIdOf(await seedTag({ slug: "nuxt", displayOrder: 3 }))

    await updateTag(nuxt, {}, 1)

    expect(await categorySlugs("FRAMEWORK")).toEqual({
      slugs: ["nuxt", "next", "vue"],
      orders: sequence(3),
    })
  })

  it("returns slug_taken on a taken slug and not_found on an unknown id", async () => {
    await seedTag({ slug: "next", displayOrder: 1 })
    const vue = tagIdOf(await seedTag({ slug: "vue", displayOrder: 2 }))

    const taken = await updateTag(vue, { slug: "next" })
    const created = await createTag(tagData({ slug: "next" }))
    const missing = await updateTag(UNKNOWN_ID, { nameFr: "Inconnu" })

    expect(taken).toEqual({ ok: false, error: { code: "slug_taken" } })
    expect(created).toEqual({ ok: false, error: { code: "slug_taken" } })
    expect(missing).toEqual({ ok: false, error: { code: "not_found" } })
  })

  it("leaves the other tags of the category untouched without a position", async () => {
    const next = await seedTag({ slug: "next", displayOrder: 1 })
    const vue = tagIdOf(await seedTag({ slug: "vue", displayOrder: 2 }))
    const nuxt = await seedTag({ slug: "nuxt", displayOrder: 3 })

    await updateTag(vue, { nameFr: "Vue.js" })

    const others = await prisma.tag.findMany({
      where: { id: { in: [next.id, nuxt.id] } },
      orderBy: { displayOrder: "asc" },
    })
    expect(others.map((tag) => tag.updatedAt)).toEqual([next.updatedAt, nuxt.updatedAt])
  })

  it("leaves the rows whose order does not change untouched when a tag moves", async () => {
    const next = await seedTag({ slug: "next", displayOrder: 1 })
    await seedTag({ slug: "vue", displayOrder: 2 })
    const nuxt = tagIdOf(await seedTag({ slug: "nuxt", displayOrder: 3 }))
    const svelte = await seedTag({ slug: "svelte", displayOrder: 4 })

    await updateTag(nuxt, {}, 2)

    expect(await categorySlugs("FRAMEWORK")).toEqual({
      slugs: ["next", "nuxt", "vue", "svelte"],
      orders: sequence(4),
    })
    const unmoved = await prisma.tag.findMany({
      where: { id: { in: [next.id, svelte.id] } },
      orderBy: { displayOrder: "asc" },
    })
    expect(unmoved.map((tag) => tag.updatedAt)).toEqual([next.updatedAt, svelte.updatedAt])
  })

  it("answers not_found when the tag vanished between the read and the write", async () => {
    const vue = await seedTag({ slug: "vue", displayOrder: 1 })
    await prisma.tag.delete({ where: { id: vue.id } })
    stubNextTransactionCall("tag", "findUnique", () => Promise.resolve(vue))

    const result = await updateTag(tagIdOf(vue), { nameFr: "Vue.js" })

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("updateTag with an expected version", () => {
  const storedVersion = (id: string) =>
    storedRecordVersion(prisma.tag.findUniqueOrThrow({ where: { id } }))

  it("refuses an update after an agent wrote the name without a version", async () => {
    const vue = tagIdOf(await seedTag({ slug: "vue", displayOrder: 1 }))
    const before = await storedVersion(vue)
    await updateTag(vue, { nameFr: "Vue.js" })

    const result = await updateTag(vue, { nameEn: "Vue 3" }, 1, before)

    expect(result).toEqual({ ok: false, error: { code: "stale" } })
    expect(await prisma.tag.findUniqueOrThrow({ where: { id: vue } })).toMatchObject({
      nameFr: "Vue.js",
      nameEn: "React",
    })
  })

  it("writes when the version is the current one", async () => {
    const vue = tagIdOf(await seedTag({ slug: "vue", displayOrder: 1 }))
    const current = await storedVersion(vue)

    const result = await updateTag(vue, { nameEn: "Vue 3" }, 1, current)

    expect(result).toEqual({ ok: true, value: { id: vue, slug: "vue" } })
    expect(await prisma.tag.findUniqueOrThrow({ where: { id: vue } })).toMatchObject({
      nameEn: "Vue 3",
    })
  })

  it("answers not_found for a tag deleted since the form opened", async () => {
    const result = await updateTag(UNKNOWN_ID, { nameEn: "Vue 3" }, 1, "2026-01-01T00:00:00.000Z")

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})

describe("deleteTag", () => {
  it("deletes an unused tag and renumbers its category without gap", async () => {
    await seedTag({ slug: "next", displayOrder: 1 })
    const vue = await seedTag({ slug: "vue", nameFr: "Vue", displayOrder: 2 })
    await seedTag({ slug: "nuxt", displayOrder: 3 })

    const result = await deleteTag(tagIdOf(vue))

    expect(result).toEqual({ ok: true, value: { id: vue.id, slug: "vue", nameFr: "Vue" } })
    expect(await categorySlugs("FRAMEWORK")).toEqual({
      slugs: ["next", "nuxt"],
      orders: sequence(2),
    })
  })

  it("refuses a tag carried by projects and returns them", async () => {
    const vue = await seedTag({ slug: "vue", displayOrder: 1 })
    const archived = await createProject({
      slug: "archive",
      titleFr: "Archive",
      status: "ARCHIVED",
      tags: { create: { tagId: vue.id } },
    })
    const draft = await createProject({
      slug: "brouillon",
      titleFr: "Brouillon",
      status: "DRAFT",
      tags: { create: { tagId: vue.id } },
    })

    const result = await deleteTag(tagIdOf(vue))

    expect(result).toMatchObject({ ok: false, error: { code: "tag_in_use" } })
    expect(!result.ok && "projects" in result.error ? result.error.projects : []).toEqual(
      expect.arrayContaining([
        { id: archived.id, slug: "archive", titleFr: "Archive", status: "ARCHIVED" },
        { id: draft.id, slug: "brouillon", titleFr: "Brouillon", status: "DRAFT" },
      ]),
    )
    expect(await prisma.tag.count({ where: { id: vue.id } })).toBe(1)
  })

  it("returns the carrier that attached the tag between the read and the delete", async () => {
    const vue = await seedTag({ slug: "vue", displayOrder: 1 })
    stubNextTransactionCall("tag", "delete", async () => {
      await createProject({
        slug: "concurrent",
        titleFr: "Concurrent",
        status: "DRAFT",
        tags: { create: { tagId: vue.id } },
      })
      // Erreur Prisma simulée : un objet à la forme de la réelle, pas une Error.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject(constraintViolation("P2003", "ProjectTag_tagId_fkey"))
    })

    const result = await deleteTag(tagIdOf(vue))

    expect(result).toMatchObject({
      ok: false,
      error: { code: "tag_in_use", projects: [{ slug: "concurrent", status: "DRAFT" }] },
    })
    expect(await prisma.tag.count({ where: { id: vue.id } })).toBe(1)
  })

  it("returns not_found for an unknown id", async () => {
    const result = await deleteTag(UNKNOWN_ID)

    expect(result).toEqual({ ok: false, error: { code: "not_found" } })
  })
})
