import "server-only"

import { workstreamNoteIdSchema, type WorkstreamId, type WorkstreamNoteId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { NoteInput } from "@/lib/schemas/workstream-items"
import type { DomainResult, NotFound } from "@/server/result"

import { createItem, writeItem, type WorkstreamItemError } from "./workstream-writes"

type NoteResult<T> = Promise<DomainResult<T, WorkstreamItemError>>

// Une date future reste permise : la note peut marquer un jalon.
export function addNote(
  workstreamId: WorkstreamId,
  input: NoteInput,
  today: Date,
): NoteResult<{ id: WorkstreamNoteId }> {
  return createItem(
    () =>
      prisma.workstreamNote.create({
        data: { text: input.text, date: input.date ?? today, workstreamId },
        select: { id: true },
      }),
    (raw) => workstreamNoteIdSchema.parse(raw),
  )
}

// Champ absent inchangé (`undefined` pour Prisma).
export function updateNote(
  id: WorkstreamNoteId,
  patch: Partial<NoteInput>,
): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.workstreamNote.update({ where: { id }, data: patch }))
}

export function deleteNote(id: WorkstreamNoteId): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.workstreamNote.delete({ where: { id } }))
}
