import "server-only"

import type { DeliverableStatus, Prisma } from "@/generated/prisma/client"
import { deliverableFileKey } from "@/lib/asset-keys"
import { mimeOf } from "@/lib/file-types"
import {
  workstreamDeliverableIdSchema,
  workstreamIdSchema,
  type WorkstreamDeliverableId,
  type WorkstreamId,
} from "@/lib/ids"
import { nextDeliverableStatus } from "@/lib/missions/workstreams"
import { prisma } from "@/lib/prisma"
import type { DeliverableInput, DeliverableLocation } from "@/lib/schemas/workstream-items"
import { lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import {
  checkDeliverableFile,
  discardMissionFile,
  newFileToken,
  withStoredObject,
  type MissionFileError,
  type StoredMissionFile,
} from "./storage"
import { createItem, type WorkstreamItemError } from "./workstream-writes"

const ORPHAN_EVENT = "workstream_deliverable:orphan_file"

export const discardDeliverableFile = (fileKey: string): Promise<void> =>
  discardMissionFile(fileKey, ORPHAN_EVENT)

// Les trois colonnes du fichier s'écrivent ensemble ou pas du tout : un livrable n'en porte jamais un jeu partiel.
const NO_FILE = { fileKey: null, fileName: null, size: null } as const

// Un livrable n'a qu'un emplacement (`CHECK` de la base) : en poser un efface les deux autres, fichier compris.
const NO_LOCATION = { url: null, reference: null, ...NO_FILE } as const

function locationData(location: DeliverableLocation) {
  switch (location.kind) {
    case "none":
      return NO_LOCATION
    case "url":
      return { ...NO_LOCATION, url: location.url }
    case "reference":
      return { ...NO_LOCATION, reference: location.reference }
  }
}

interface LockedDeliverable {
  readonly status: DeliverableStatus
  readonly fileKey: string | null
}

// Verrou de la ligne puis relecture : l'état sur lequel l'écriture se décide ne change plus avant elle.
function withLockedDeliverable<T>(
  id: WorkstreamDeliverableId,
  write: (tx: Prisma.TransactionClient, current: LockedDeliverable) => Promise<T>,
): Promise<DomainResult<T, NotFound>> {
  return prisma.$transaction(async (tx): Promise<DomainResult<T, NotFound>> => {
    await lockRow(tx, "WorkstreamDeliverable", id)
    const current = await tx.workstreamDeliverable.findUnique({
      where: { id },
      select: { status: true, fileKey: true },
    })
    return current ? ok(await write(tx, current)) : fail({ code: "not_found" })
  })
}

export async function addDeliverable(
  workstreamId: WorkstreamId,
  input: DeliverableInput,
  today: Date,
): Promise<DomainResult<{ id: WorkstreamDeliverableId }, WorkstreamItemError>> {
  return createItem(
    () =>
      prisma.workstreamDeliverable.create({
        data: {
          workstreamId,
          label: input.label,
          group: input.group,
          status: input.status ?? "PREVU",
          statusChangedOn: today,
          ...locationData(input.location),
        },
        select: { id: true },
      }),
    (raw) => workstreamDeliverableIdSchema.parse(raw),
  )
}

// Champ absent inchangé (`undefined` pour Prisma), `null` l'efface.
export async function updateDeliverable(
  id: WorkstreamDeliverableId,
  patch: Partial<DeliverableInput>,
  today: Date,
): Promise<DomainResult<true, NotFound>> {
  const { location, status, ...fields } = patch
  const result = await withLockedDeliverable(id, async (tx, current) => {
    await tx.workstreamDeliverable.update({
      where: { id },
      data: {
        ...fields,
        status,
        ...(status !== undefined && status !== current.status ? { statusChangedOn: today } : {}),
        ...(location === undefined ? {} : locationData(location)),
      },
    })
    return location === undefined ? null : current.fileKey
  })
  if (!result.ok) return result

  // Après le commit seulement : une écriture annulée garde son fichier.
  if (result.value !== null) await discardDeliverableFile(result.value)
  return ok(true)
}

// Sans écriture quand le statut ne change pas : la date de passage à « fait » ne se repose pas.
export async function advanceDeliverable(
  id: WorkstreamDeliverableId,
  today: Date,
): Promise<DomainResult<{ status: DeliverableStatus }, NotFound>> {
  return withLockedDeliverable(id, async (tx, current) => {
    const status = nextDeliverableStatus(current.status)
    if (status !== current.status) {
      await tx.workstreamDeliverable.update({
        where: { id },
        data: { status, statusChangedOn: today },
      })
    }
    return { status }
  })
}

export async function attachDeliverableFile(
  id: WorkstreamDeliverableId,
  file: File,
): Promise<DomainResult<true, NotFound | MissionFileError>> {
  // Lu hors verrou : le chantier d'un livrable ne change jamais. Un livrable déjà disparu ne dépose rien,
  // et ne coûte ni la lecture du fichier ni la preuve de ses octets.
  const existing = await prisma.workstreamDeliverable.findUnique({
    where: { id },
    select: { workstreamId: true },
  })
  if (!existing) return fail({ code: "not_found" })

  const checked = await checkDeliverableFile(file)
  if (!checked.ok) return checked

  const stored: StoredMissionFile = {
    fileKey: deliverableFileKey(
      workstreamIdSchema.parse(existing.workstreamId),
      newFileToken(),
      checked.value.extension,
    ),
    fileName: file.name,
    size: file.size,
  }
  const result = await withStoredObject(
    stored,
    checked.value.bytes,
    mimeOf(checked.value.extension),
    ORPHAN_EVENT,
    (written) =>
      withLockedDeliverable(id, async (tx, current) => {
        await tx.workstreamDeliverable.update({
          where: { id },
          data: { ...NO_LOCATION, ...written },
        })
        return current.fileKey
      }),
  )
  if (!result.ok) return result

  // Après le commit seulement : un dépôt annulé garde l'ancien fichier.
  if (result.value !== null) await discardDeliverableFile(result.value)
  return ok(true)
}

export async function detachDeliverableFile(
  id: WorkstreamDeliverableId,
): Promise<DomainResult<true, NotFound>> {
  const result = await withLockedDeliverable(id, async (tx, current) => {
    if (current.fileKey !== null) {
      await tx.workstreamDeliverable.update({ where: { id }, data: NO_FILE })
    }
    return current.fileKey
  })
  if (!result.ok) return result

  if (result.value !== null) await discardDeliverableFile(result.value)
  return ok(true)
}

export async function deleteDeliverable(
  id: WorkstreamDeliverableId,
): Promise<DomainResult<{ removedFiles: readonly string[] }, NotFound>> {
  const result = await withLockedDeliverable(id, async (tx, current) => {
    await tx.workstreamDeliverable.delete({ where: { id } })
    return current.fileKey
  })
  if (!result.ok) return result

  // Après le commit seulement : une suppression annulée garde son fichier.
  if (result.value === null) return ok({ removedFiles: [] })
  await discardDeliverableFile(result.value)
  return ok({ removedFiles: [result.value] })
}
