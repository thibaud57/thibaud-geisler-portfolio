import "server-only"

import { workstreamTaskIdSchema, type WorkstreamId, type WorkstreamTaskId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { TaskInput } from "@/lib/schemas/workstream-items"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { createItem, writeItem, type WorkstreamItemError } from "./workstream-writes"

type TaskResult<T> = Promise<DomainResult<T, WorkstreamItemError>>

export function addTask(
  workstreamId: WorkstreamId,
  input: TaskInput,
): TaskResult<{ id: WorkstreamTaskId }> {
  return createItem(
    () => prisma.workstreamTask.create({ data: { ...input, workstreamId }, select: { id: true } }),
    (raw) => workstreamTaskIdSchema.parse(raw),
  )
}

// Champ absent inchangé (`undefined` pour Prisma), `null` l'efface.
export function updateTask(
  id: WorkstreamTaskId,
  patch: Partial<TaskInput>,
): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.workstreamTask.update({ where: { id }, data: patch }))
}

// Cocher une tâche déjà faite garde sa première date (le CRA lit `doneOn` par période) :
// elle ne se pose que si elle est nulle, en une instruction. Décocher l'efface.
export async function setTaskDone(
  id: WorkstreamTaskId,
  done: boolean,
  today: Date,
): Promise<DomainResult<true, NotFound>> {
  if (!done) {
    return writeItem(() => prisma.workstreamTask.update({ where: { id }, data: { doneOn: null } }))
  }

  const { count } = await prisma.workstreamTask.updateMany({
    where: { id, doneOn: null },
    data: { doneOn: today },
  })
  if (count > 0) return ok(true)

  // Aucune ligne posée : tâche déjà cochée (même état) ou disparue.
  return (await prisma.workstreamTask.count({ where: { id } })) > 0
    ? ok(true)
    : fail({ code: "not_found" })
}

export function deleteTask(id: WorkstreamTaskId): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.workstreamTask.delete({ where: { id } }))
}
