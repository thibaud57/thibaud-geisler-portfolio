"use server"

import "server-only"
import { updateTag as updateCacheTag } from "next/cache"

import type { TagKind } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { getCurrentUser } from "@/lib/get-current-user"
import { tagIdSchema, type TagId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import { idsOf, sameIdSet } from "@/lib/reorder"
import { tagReorderSchema, tagSchema, type TagInput } from "@/lib/schemas/tag"
import { createActionLogger, rowExists } from "@/lib/server-utils"
import { fail, type DomainResult } from "@/server/result"
import {
  createTag as createTagRecord,
  deleteTag as deleteTagRecord,
  findCategoryOrders,
  invalidateTagCaches,
  renumberTags,
  updateTag as updateTagRecord,
  type TagSummary,
  type TagWriteError,
} from "@/server/portfolio/tags"

import { withFormVersion } from "./_support/record-version"
import {
  type ActionEvents,
  type DomainFailure,
  deleteEntity,
  formStateHandlers,
  saveEntity,
} from "./_support/shared"
import { type TagDeleteState, type TagFormState, type TagReorderState } from "./tags.types"

function updateTagCaches(): void {
  invalidateTagCaches(updateCacheTag)
}

// Le refus du domaine remonte par exception : deleteEntity n'invalide les caches qu'après un destroy abouti.
class TagInUseRefusal extends Error {}

async function destroyTag(id: TagId): Promise<void> {
  const result = await deleteTagRecord(id)
  if (result.ok) return
  switch (result.error.code) {
    // Déjà supprimé ailleurs : succès idempotent.
    case "not_found":
      return
    case "tag_in_use":
      throw new TagInUseRefusal()
    default:
      return assertNever(result.error)
  }
}

const tagExists = (id: string) => rowExists(prisma.tag, { id })

function mapDomainError(error: TagWriteError): DomainFailure<TagFormState> {
  switch (error.code) {
    case "slug_taken":
      return {
        state: {
          ok: false,
          errors: { slug: ["Ce slug est déjà utilisé."] },
          message: "slug_taken",
        },
        invalidate: false,
      }
    case "not_found":
      return { state: { ok: false, errors: {}, message: "tag_not_found" }, invalidate: true }
    default:
      return assertNever(error)
  }
}

function saveTag(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (data: TagInput) => Promise<DomainResult<TagSummary, TagWriteError | StaleError>>,
): Promise<TagFormState> {
  return saveEntity<TagInput, TagFormState, TagSummary, TagWriteError | StaleError>({
    actionName,
    events,
    schema: tagSchema,
    input: Object.fromEntries(formData),
    persist,
    successLogFields: (data) => ({ slug: data.slug }),
    invalidateCaches: updateTagCaches,
    onDomainError: mapDomainError,
    ...formStateHandlers<TagInput>(undefined),
  })
}

export async function createTag(
  _prevState: TagFormState,
  formData: FormData,
): Promise<TagFormState> {
  // Défense en profondeur dans chaque action exportée, jamais dans saveTag : le layout protège les
  // pages, pas les actions. Placé hors de l'instrumentation, unauthorized() serait avalé et masqué en unknown_error.
  await getCurrentUser()

  return saveTag(
    "createTag",
    { success: "tag:created", failure: "tag:create_failed" },
    formData,
    ({ displayOrder, ...fields }) => createTagRecord(fields, displayOrder),
  )
}

export async function updateTag(
  id: string,
  _prevState: TagFormState,
  formData: FormData,
): Promise<TagFormState> {
  await getCurrentUser()

  return saveTag(
    "updateTag",
    { success: "tag:updated", failure: "tag:update_failed" },
    formData,
    withFormVersion(formData, async ({ displayOrder, ...fields }: TagInput, version) => {
      // Un id invalide vaut un tag supprimé.
      const parsedId = tagIdSchema.safeParse(id)
      return parsedId.success
        ? updateTagRecord(parsedId.data, fields, displayOrder, version)
        : fail({ code: "not_found" })
    }),
  )
}

export async function deleteTag(rawId: string): Promise<TagDeleteState> {
  await getCurrentUser()

  const parsedId = tagIdSchema.safeParse(rawId)
  // Un id invalide ne désigne aucun tag : même réponse idempotente qu'un tag déjà supprimé.
  if (!parsedId.success) return { ok: true, message: null }
  const id = parsedId.data

  return deleteEntity<TagDeleteState>({
    actionName: "deleteTag",
    events: { success: "tag:deleted", failure: "tag:delete_failed" },
    successLogFields: { id },
    exists: () => tagExists(id),
    destroy: () => destroyTag(id),
    invalidateCaches: updateTagCaches,
    onSuccess: () => ({ ok: true, message: null }),
    mapError: (err) =>
      err instanceof TagInUseRefusal ? { ok: false, message: "tag_in_use" } : null,
    onUnknownError: () => ({ ok: false, message: "unknown_error" }),
  })
}

export async function reorderTags(
  kind: TagKind,
  orderedIds: readonly string[],
): Promise<TagReorderState> {
  await getCurrentUser()

  return createActionLogger("reorderTags", async ({ log }) => {
    const result = tagReorderSchema.safeParse({ kind, orderedIds })
    if (!result.success) {
      return { ok: false, message: "invalid_order" }
    }

    try {
      const orders = await findCategoryOrders(result.data.kind)

      // Une création ou une suppression survenue entre l'affichage de la liste et le dépôt du glisser-déposer
      // rend l'ordre reçu périmé : réécrire un sous-ensemble laisserait des displayOrder en doublon ou troués
      // dans la catégorie.
      if (!sameIdSet(idsOf(orders), result.data.orderedIds)) {
        return { ok: false, message: "stale_order" }
      }

      await prisma.$transaction(renumberTags(prisma.tag, result.data.orderedIds, orders))

      updateTagCaches()
      log.info({
        event: "tag:reordered",
        kind: result.data.kind,
        count: result.data.orderedIds.length,
      })
      return { ok: true, message: null }
    } catch (err) {
      log.error({ err, event: "tag:reorder_failed" })
      return { ok: false, message: "unknown_error" }
    }
  })
}
