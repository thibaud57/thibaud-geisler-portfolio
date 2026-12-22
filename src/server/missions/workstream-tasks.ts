import "server-only"

import {
  workstreamIdSchema,
  workstreamTaskIdSchema,
  type WorkstreamEpicId,
  type WorkstreamId,
  type WorkstreamTaskId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { TaskInput } from "@/lib/schemas/workstream-items"
import { isPrismaError, rowExists, violatedConstraint } from "@/lib/server-utils"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { createItem, writeItem, type WorkstreamItemError } from "./workstream-writes"

interface EpicNotFound {
  code: "epic_not_found"
}

export type WorkstreamTaskError = WorkstreamItemError | EpicNotFound

// L'epic d'une tâche est du même chantier. Supprimé entre la lecture et l'écriture, sa clé étrangère l'attrape.
async function withEpicOf<T, E extends { code: string }>(
  workstreamId: WorkstreamId,
  epicId: WorkstreamEpicId | null | undefined,
  write: () => Promise<DomainResult<T, E>>,
): Promise<DomainResult<T, E | EpicNotFound>> {
  if (epicId && !(await rowExists(prisma.workstreamEpic, { id: epicId, workstreamId }))) {
    return fail({ code: "epic_not_found" })
  }

  try {
    return await write()
  } catch (err) {
    if (isPrismaError(err, "P2003") && violatedConstraint(err)?.includes("epicId")) {
      return fail({ code: "epic_not_found" })
    }
    throw err
  }
}

export function addTask(
  workstreamId: WorkstreamId,
  input: TaskInput,
): Promise<DomainResult<{ id: WorkstreamTaskId }, WorkstreamTaskError>> {
  return withEpicOf(workstreamId, input.epicId, () =>
    createItem(
      () =>
        prisma.workstreamTask.create({ data: { ...input, workstreamId }, select: { id: true } }),
      (raw) => workstreamTaskIdSchema.parse(raw),
    ),
  )
}

// Champ absent inchangé (`undefined` pour Prisma), `null` l'efface.
export async function updateTask(
  id: WorkstreamTaskId,
  patch: Partial<TaskInput>,
): Promise<DomainResult<true, NotFound | EpicNotFound>> {
  const write = () => writeItem(() => prisma.workstreamTask.update({ where: { id }, data: patch }))
  if (!patch.epicId) return write()

  // Lu hors verrou : le chantier d'une tâche ne change jamais.
  const task = await prisma.workstreamTask.findUnique({
    where: { id },
    select: { workstreamId: true },
  })
  if (!task) return fail({ code: "not_found" })

  return withEpicOf(workstreamIdSchema.parse(task.workstreamId), patch.epicId, write)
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
  return (await rowExists(prisma.workstreamTask, { id })) ? ok(true) : fail({ code: "not_found" })
}

export function deleteTask(id: WorkstreamTaskId): Promise<DomainResult<true, NotFound>> {
  return writeItem(() => prisma.workstreamTask.delete({ where: { id } }))
}
