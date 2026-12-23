"use server"

import "server-only"

import type { z } from "zod"

import { assertNever } from "@/lib/assert-never"
import { zonedToday } from "@/lib/date-time"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  workstreamEpicIdSchema,
  workstreamIdSchema,
  workstreamNoteIdSchema,
  workstreamOpenPointIdSchema,
  workstreamTaskIdSchema,
  type WorkstreamEpicId,
  type WorkstreamNoteId,
  type WorkstreamOpenPointId,
  type WorkstreamTaskId,
} from "@/lib/ids"
import {
  epicInputSchema,
  openPointInputSchema,
  openPointUpdateSchema,
  taskDoneSchema,
  taskInputSchema,
  type EpicInput,
  type NoteInput,
  type OpenPointInput,
  type OpenPointUpdateInput,
  type TaskInput,
} from "@/lib/schemas/workstream-items"
import { optionalStringField, stringField } from "@/lib/server-utils"
import {
  addEpic,
  deleteEpic,
  renameEpic,
  type WorkstreamEpicError,
} from "@/server/missions/workstream-epics"
import { addNote, deleteNote, updateNote } from "@/server/missions/workstream-notes"
import {
  addOpenPoint,
  deleteOpenPoint,
  reopenOpenPoint,
  resolveOpenPoint,
  updateOpenPoint,
  type OpenPointError,
} from "@/server/missions/workstream-open-points"
import {
  addTask,
  deleteTask,
  setTaskDone,
  updateTask,
  type WorkstreamTaskError,
} from "@/server/missions/workstream-tasks"
import type { WorkstreamItemError } from "@/server/missions/workstream-writes"
import type { DomainResult, NotFound } from "@/server/result"

import { invalidateMissionCaches } from "./_support/mission-caches"
import { collectNoteValues, saveNote } from "./_support/note-save"
import {
  type ActionEvents,
  changeEntity,
  changeFailure,
  deleteEntity,
  deleteResult,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  NO_INPUT,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  EpicFormMessage,
  EpicFormState,
  OpenPointChangeState,
  OpenPointFormMessage,
  OpenPointFormState,
  TaskChangeState,
  TaskFormMessage,
  TaskFormState,
  WorkstreamNoteFormMessage,
  WorkstreamNoteFormState,
} from "./workstream-items.types"

function itemMessage<TNotFound extends string>(
  error: WorkstreamItemError,
  notFound: TNotFound,
): "workstream_not_found" | TNotFound {
  switch (error.code) {
    case "workstream_not_found":
      return "workstream_not_found"
    case "not_found":
      return notFound
    default:
      return assertNever(error)
  }
}

function collectTaskValues(formData: FormData): TaskFormState["values"] {
  return {
    label: stringField(formData, "label"),
    epicId: stringField(formData, "epicId"),
  }
}

const taskFailure = domainFailure<TaskInput, TaskFormMessage>

const taskMessage = (error: WorkstreamTaskError): TaskFormMessage =>
  error.code === "epic_not_found" ? error.code : itemMessage(error, "task_not_found")

function saveTask<TValue>(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (data: TaskInput) => Promise<DomainResult<TValue, WorkstreamTaskError>>,
  successLogFields: (written: TValue) => Record<string, unknown>,
): Promise<TaskFormState> {
  const values = collectTaskValues(formData)

  return saveEntity<TaskInput, TaskFormState, TValue, WorkstreamTaskError>({
    actionName,
    events,
    schema: taskInputSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => successLogFields(written),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error): DomainFailure<TaskFormState> =>
      taskFailure(values, {}, taskMessage(error), true),
    ...formStateHandlers(values),
  })
}

export async function addTaskAction(
  rawWorkstreamId: string,
  _prevState: TaskFormState,
  formData: FormData,
): Promise<TaskFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamIdSchema,
    rawWorkstreamId,
    () => taskFailure(collectTaskValues(formData), {}, "workstream_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const workstreamId = parsedId.id

  return saveTask(
    "addTask",
    { success: "workstream_task:created", failure: "workstream_task:create_failed" },
    formData,
    (data) => addTask(workstreamId, data),
    (written: { id: WorkstreamTaskId }) => ({ id: written.id, workstreamId }),
  )
}

export async function updateTaskAction(
  id: string,
  _prevState: TaskFormState,
  formData: FormData,
): Promise<TaskFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamTaskIdSchema,
    id,
    () => taskFailure(collectTaskValues(formData), {}, "task_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const taskId = parsedId.id

  return saveTask(
    "updateTask",
    { success: "workstream_task:updated", failure: "workstream_task:update_failed" },
    formData,
    (data) => updateTask(taskId, data),
    () => ({ id: taskId }),
  )
}

export async function setTaskDoneAction(id: string, done: boolean): Promise<TaskChangeState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamTaskIdSchema,
    id,
    () => changeFailure("task_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const taskId = parsedId.id

  return changeEntity({
    actionName: "setTaskDone",
    events: { success: "workstream_task:done_set", failure: "workstream_task:done_set_failed" },
    schema: taskDoneSchema,
    input: { done },
    persist: (data) => setTaskDone(taskId, data.done, zonedToday(new Date())),
    successLogFields: (data) => ({ id: taskId, done: data.done }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: () => changeFailure("task_not_found", true),
  })
}

export async function deleteTaskAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, WorkstreamTaskId, NotFound>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteTask",
    events: { success: "workstream_task:deleted", failure: "workstream_task:delete_failed" },
    rawId: id,
    idSchema: workstreamTaskIdSchema,
    successLogFields: (itemId) => ({ id: itemId }),
    run: deleteTask,
  })
}

const collectEpicValues = (formData: FormData): EpicFormState["values"] => ({
  name: stringField(formData, "name"),
})

const epicFailure = domainFailure<EpicInput, EpicFormMessage>

function mapEpicError(
  error: WorkstreamEpicError,
  values: EpicFormState["values"],
): DomainFailure<EpicFormState> {
  if (error.code === "name_taken") {
    return epicFailure(values, { name: ["Un epic de ce chantier porte déjà ce nom"] }, null)
  }
  return epicFailure(values, {}, itemMessage(error, "epic_not_found"), true)
}

function saveEpic<TValue>(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (data: EpicInput) => Promise<DomainResult<TValue, WorkstreamEpicError>>,
  savedId: (written: TValue) => WorkstreamEpicId,
  logContext: Record<string, unknown> = {},
): Promise<EpicFormState> {
  const values = collectEpicValues(formData)

  return saveEntity<EpicInput, EpicFormState, TValue, WorkstreamEpicError>({
    actionName,
    events,
    schema: epicInputSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => ({ id: savedId(written), ...logContext }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error) => mapEpicError(error, values),
    ...formStateHandlers(values),
    onSuccess: (written) => ({ ok: true, errors: {}, message: null, savedId: savedId(written) }),
  })
}

export async function addEpicAction(
  rawWorkstreamId: string,
  _prevState: EpicFormState,
  formData: FormData,
): Promise<EpicFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamIdSchema,
    rawWorkstreamId,
    () => epicFailure(collectEpicValues(formData), {}, "workstream_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const workstreamId = parsedId.id

  return saveEpic(
    "addEpic",
    { success: "workstream_epic:created", failure: "workstream_epic:create_failed" },
    formData,
    (data) => addEpic(workstreamId, data),
    (written: { id: WorkstreamEpicId }) => written.id,
    { workstreamId },
  )
}

export async function renameEpicAction(
  id: string,
  _prevState: EpicFormState,
  formData: FormData,
): Promise<EpicFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamEpicIdSchema,
    id,
    () => epicFailure(collectEpicValues(formData), {}, "epic_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const epicId = parsedId.id

  return saveEpic(
    "renameEpic",
    { success: "workstream_epic:renamed", failure: "workstream_epic:rename_failed" },
    formData,
    (data) => renameEpic(epicId, data),
    () => epicId,
  )
}

export async function deleteEpicAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, WorkstreamEpicId, NotFound>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteEpic",
    events: { success: "workstream_epic:deleted", failure: "workstream_epic:delete_failed" },
    rawId: id,
    idSchema: workstreamEpicIdSchema,
    successLogFields: (itemId) => ({ id: itemId }),
    run: deleteEpic,
  })
}

function collectOpenPointValues(formData: FormData): OpenPointFormState["values"] {
  return {
    text: stringField(formData, "text"),
    openedOn: stringField(formData, "openedOn"),
    resolution: optionalStringField(formData, "resolution"),
  }
}

const openPointFailure = domainFailure<OpenPointUpdateInput, OpenPointFormMessage>

function mapOpenPointError(
  error: OpenPointError,
  values: OpenPointFormState["values"],
): DomainFailure<OpenPointFormState> {
  if (error.code === "opened_in_future") {
    return openPointFailure(values, { openedOn: ["Un point ne s'ouvre pas dans le futur"] }, null)
  }
  return openPointFailure(values, {}, itemMessage(error, "open_point_not_found"), true)
}

function saveOpenPoint<TData extends OpenPointInput, TValue>(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  schema: z.ZodType<TData>,
  persist: (data: TData) => Promise<DomainResult<TValue, OpenPointError>>,
  successLogFields: (written: TValue) => Record<string, unknown>,
): Promise<OpenPointFormState> {
  const values = collectOpenPointValues(formData)

  return saveEntity<TData, OpenPointFormState, TValue, OpenPointError>({
    actionName,
    events,
    schema,
    input: values,
    persist,
    successLogFields: (_data, written) => successLogFields(written),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error) => mapOpenPointError(error, values),
    ...formStateHandlers(values),
  })
}

export async function addOpenPointAction(
  rawWorkstreamId: string,
  _prevState: OpenPointFormState,
  formData: FormData,
): Promise<OpenPointFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamIdSchema,
    rawWorkstreamId,
    () => openPointFailure(collectOpenPointValues(formData), {}, "workstream_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const workstreamId = parsedId.id

  return saveOpenPoint(
    "addOpenPoint",
    { success: "workstream_open_point:created", failure: "workstream_open_point:create_failed" },
    formData,
    openPointInputSchema,
    (data) => addOpenPoint(workstreamId, data, zonedToday(new Date())),
    (written: { id: WorkstreamOpenPointId }) => ({ id: written.id, workstreamId }),
  )
}

export async function updateOpenPointAction(
  id: string,
  _prevState: OpenPointFormState,
  formData: FormData,
): Promise<OpenPointFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamOpenPointIdSchema,
    id,
    () => openPointFailure(collectOpenPointValues(formData), {}, "open_point_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const openPointId = parsedId.id

  return saveOpenPoint(
    "updateOpenPoint",
    { success: "workstream_open_point:updated", failure: "workstream_open_point:update_failed" },
    formData,
    openPointUpdateSchema,
    (data) => updateOpenPoint(openPointId, data, zonedToday(new Date())),
    () => ({ id: openPointId }),
  )
}

async function changeOpenPoint(
  rawId: string,
  actionName: string,
  events: ActionEvents,
  persist: (id: WorkstreamOpenPointId) => Promise<DomainResult<true, NotFound>>,
): Promise<OpenPointChangeState> {
  const parsedId = parseIdOrNotFound(
    workstreamOpenPointIdSchema,
    rawId,
    () => changeFailure("open_point_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const openPointId = parsedId.id

  return changeEntity({
    actionName,
    events,
    schema: NO_INPUT,
    input: {},
    persist: () => persist(openPointId),
    successLogFields: () => ({ id: openPointId }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: () => changeFailure("open_point_not_found", true),
  })
}

export async function resolveOpenPointAction(id: string): Promise<OpenPointChangeState> {
  await getCurrentUser()

  return changeOpenPoint(
    id,
    "resolveOpenPoint",
    { success: "workstream_open_point:resolved", failure: "workstream_open_point:resolve_failed" },
    (openPointId) => resolveOpenPoint(openPointId, {}, zonedToday(new Date())),
  )
}

export async function reopenOpenPointAction(id: string): Promise<OpenPointChangeState> {
  await getCurrentUser()

  return changeOpenPoint(
    id,
    "reopenOpenPoint",
    { success: "workstream_open_point:reopened", failure: "workstream_open_point:reopen_failed" },
    reopenOpenPoint,
  )
}

export async function deleteOpenPointAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, WorkstreamOpenPointId, NotFound>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteOpenPoint",
    events: {
      success: "workstream_open_point:deleted",
      failure: "workstream_open_point:delete_failed",
    },
    rawId: id,
    idSchema: workstreamOpenPointIdSchema,
    successLogFields: (itemId) => ({ id: itemId }),
    run: deleteOpenPoint,
  })
}

const noteFailure = domainFailure<NoteInput, WorkstreamNoteFormMessage>

export async function addNoteAction(
  rawWorkstreamId: string,
  _prevState: WorkstreamNoteFormState,
  formData: FormData,
): Promise<WorkstreamNoteFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamIdSchema,
    rawWorkstreamId,
    () => noteFailure(collectNoteValues(formData), {}, "workstream_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const workstreamId = parsedId.id

  return saveNote({
    actionName: "addNote",
    events: { success: "workstream_note:created", failure: "workstream_note:create_failed" },
    formData,
    persist: (data) => addNote(workstreamId, data, zonedToday(new Date())),
    successLogFields: (written: { id: WorkstreamNoteId }) => ({ id: written.id, workstreamId }),
    invalidateCaches: invalidateMissionCaches,
    messageOf: (error) => itemMessage(error, "note_not_found"),
  })
}

export async function updateNoteAction(
  id: string,
  _prevState: WorkstreamNoteFormState,
  formData: FormData,
): Promise<WorkstreamNoteFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamNoteIdSchema,
    id,
    () => noteFailure(collectNoteValues(formData), {}, "note_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const noteId = parsedId.id

  return saveNote({
    actionName: "updateNote",
    events: { success: "workstream_note:updated", failure: "workstream_note:update_failed" },
    formData,
    persist: (data) => updateNote(noteId, data),
    successLogFields: () => ({ id: noteId }),
    invalidateCaches: invalidateMissionCaches,
    messageOf: (error) => itemMessage(error, "note_not_found"),
  })
}

export async function deleteNoteAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  return deleteEntity<DeleteState, WorkstreamNoteId, NotFound>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteNote",
    events: { success: "workstream_note:deleted", failure: "workstream_note:delete_failed" },
    rawId: id,
    idSchema: workstreamNoteIdSchema,
    successLogFields: (itemId) => ({ id: itemId }),
    run: deleteNote,
  })
}
