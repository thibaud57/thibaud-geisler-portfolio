"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import { zonedToday } from "@/lib/date-time"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  workstreamDeliverableIdSchema,
  workstreamIdSchema,
  workstreamNoteIdSchema,
  workstreamOpenPointIdSchema,
  workstreamTaskIdSchema,
  type WorkstreamDeliverableId,
  type WorkstreamNoteId,
  type WorkstreamOpenPointId,
  type WorkstreamTaskId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import {
  deliverableInputSchema,
  deliverableUpdateSchema,
  noteInputSchema,
  openPointInputSchema,
  openPointResolutionSchema,
  taskDoneSchema,
  taskInputSchema,
  type DeliverableInput,
  type DeliverableUpdateInput,
  type NoteInput,
  type OpenPointInput,
  type OpenPointResolution,
  type TaskInput,
} from "@/lib/schemas/workstream-items"
import { optionalStringField, rowExists, stringField } from "@/lib/server-utils"
import {
  addDeliverable,
  advanceDeliverable,
  deleteDeliverable,
  detachDeliverableFile,
  updateDeliverable,
} from "@/server/missions/workstream-deliverables"
import { addNote, deleteNote, updateNote } from "@/server/missions/workstream-notes"
import {
  addOpenPoint,
  deleteOpenPoint,
  reopenOpenPoint,
  resolveOpenPoint,
  updateOpenPoint,
  type OpenPointError,
} from "@/server/missions/workstream-open-points"
import { addTask, deleteTask, setTaskDone, updateTask } from "@/server/missions/workstream-tasks"
import type { WorkstreamItemError } from "@/server/missions/workstream-writes"
import { ok, type DomainResult } from "@/server/result"

import { invalidateMissionCaches } from "./_support/mission-caches"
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
  DeliverableChangeState,
  DeliverableFormFields,
  DeliverableFormMessage,
  DeliverableFormState,
  NoteFormMessage,
  NoteFormState,
  OpenPointChangeState,
  OpenPointFormMessage,
  OpenPointFormState,
  OpenPointResolutionFormState,
  TaskChangeState,
  TaskFormMessage,
  TaskFormState,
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

// Tâches

function collectTaskValues(formData: FormData): TaskFormState["values"] {
  return {
    label: stringField(formData, "label"),
    group: stringField(formData, "group"),
    ticketRef: stringField(formData, "ticketRef"),
    ticketUrl: stringField(formData, "ticketUrl"),
  }
}

const taskFailure = domainFailure<TaskInput, TaskFormMessage>

function saveTask<TValue>(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (data: TaskInput) => Promise<DomainResult<TValue, WorkstreamItemError>>,
  successLogFields: (written: TValue) => Record<string, unknown>,
): Promise<TaskFormState> {
  const values = collectTaskValues(formData)

  return saveEntity<TaskInput, TaskFormState, TValue, WorkstreamItemError>({
    actionName,
    events,
    schema: taskInputSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => successLogFields(written),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error): DomainFailure<TaskFormState> =>
      taskFailure(values, {}, itemMessage(error, "task_not_found"), true),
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

  const parsedId = workstreamTaskIdSchema.safeParse(id)

  return deleteEntity<DeleteState, { code: "not_found" }>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteTask",
    events: { success: "workstream_task:deleted", failure: "workstream_task:delete_failed" },
    successLogFields: { id },
    exists: () => rowExists(prisma.workstreamTask, { id }),
    destroy: () => (parsedId.success ? deleteTask(parsedId.data) : Promise.resolve(ok(true))),
  })
}

// Livrables

function collectDeliverableValues(formData: FormData): DeliverableFormState["values"] {
  return {
    label: stringField(formData, "label"),
    group: stringField(formData, "group"),
    status: optionalStringField(formData, "status"),
    location: optionalStringField(formData, "location"),
    url: stringField(formData, "url"),
    reference: stringField(formData, "reference"),
  }
}

// Un formulaire de modification sans genre d'emplacement laisse l'emplacement en place, fichier compris.
function collectDeliverableInput(formData: FormData, defaultKind: "none" | undefined): unknown {
  const kind = optionalStringField(formData, "location") ?? defaultKind
  return {
    label: stringField(formData, "label"),
    group: stringField(formData, "group"),
    status: optionalStringField(formData, "status"),
    location:
      kind === undefined
        ? undefined
        : {
            kind,
            url: stringField(formData, "url"),
            reference: stringField(formData, "reference"),
          },
  }
}

const deliverableFailure = domainFailure<DeliverableFormFields, DeliverableFormMessage>

function mapDeliverableError(
  error: WorkstreamItemError,
  values: DeliverableFormState["values"],
): DomainFailure<DeliverableFormState> {
  return deliverableFailure(values, {}, itemMessage(error, "deliverable_not_found"), true)
}

export async function addDeliverableAction(
  rawWorkstreamId: string,
  _prevState: DeliverableFormState,
  formData: FormData,
): Promise<DeliverableFormState> {
  await getCurrentUser()

  const values = collectDeliverableValues(formData)
  const parsedId = parseIdOrNotFound(
    workstreamIdSchema,
    rawWorkstreamId,
    () => deliverableFailure(values, {}, "workstream_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const workstreamId = parsedId.id

  return saveEntity<
    DeliverableInput,
    DeliverableFormState,
    { id: WorkstreamDeliverableId },
    WorkstreamItemError
  >({
    actionName: "addDeliverable",
    events: {
      success: "workstream_deliverable:created",
      failure: "workstream_deliverable:create_failed",
    },
    schema: deliverableInputSchema,
    input: collectDeliverableInput(formData, "none"),
    persist: (data) => addDeliverable(workstreamId, data, zonedToday(new Date())),
    successLogFields: (_data, deliverable) => ({ id: deliverable.id, workstreamId }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error) => mapDeliverableError(error, values),
    ...formStateHandlers<DeliverableFormFields>(values),
  })
}

export async function updateDeliverableAction(
  id: string,
  _prevState: DeliverableFormState,
  formData: FormData,
): Promise<DeliverableFormState> {
  await getCurrentUser()

  const values = collectDeliverableValues(formData)
  const parsedId = parseIdOrNotFound(
    workstreamDeliverableIdSchema,
    id,
    () => deliverableFailure(values, {}, "deliverable_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const deliverableId = parsedId.id

  return saveEntity<DeliverableUpdateInput, DeliverableFormState, true, WorkstreamItemError>({
    actionName: "updateDeliverable",
    events: {
      success: "workstream_deliverable:updated",
      failure: "workstream_deliverable:update_failed",
    },
    schema: deliverableUpdateSchema,
    input: collectDeliverableInput(formData, undefined),
    persist: (data) => updateDeliverable(deliverableId, data, zonedToday(new Date())),
    successLogFields: () => ({ id: deliverableId }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error) => mapDeliverableError(error, values),
    ...formStateHandlers<DeliverableFormFields>(values),
  })
}

export async function advanceDeliverableAction(id: string): Promise<DeliverableChangeState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamDeliverableIdSchema,
    id,
    () => changeFailure("deliverable_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const deliverableId = parsedId.id

  return changeEntity({
    actionName: "advanceDeliverable",
    events: {
      success: "workstream_deliverable:advanced",
      failure: "workstream_deliverable:advance_failed",
    },
    schema: NO_INPUT,
    input: {},
    persist: () => advanceDeliverable(deliverableId, zonedToday(new Date())),
    successLogFields: (_data, advanced) => ({ id: deliverableId, status: advanced.status }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: () => changeFailure("deliverable_not_found", true),
  })
}

export async function detachDeliverableFileAction(id: string): Promise<DeliverableChangeState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamDeliverableIdSchema,
    id,
    () => changeFailure("deliverable_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const deliverableId = parsedId.id

  return changeEntity({
    actionName: "detachDeliverableFile",
    events: {
      success: "workstream_deliverable:file_detached",
      failure: "workstream_deliverable:file_detach_failed",
    },
    schema: NO_INPUT,
    input: {},
    persist: () => detachDeliverableFile(deliverableId),
    successLogFields: () => ({ id: deliverableId }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: () => changeFailure("deliverable_not_found", true),
  })
}

export async function deleteDeliverableAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  const parsedId = workstreamDeliverableIdSchema.safeParse(id)

  return deleteEntity<DeleteState, { code: "not_found" }>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteDeliverable",
    events: {
      success: "workstream_deliverable:deleted",
      failure: "workstream_deliverable:delete_failed",
    },
    successLogFields: { id },
    exists: () => rowExists(prisma.workstreamDeliverable, { id }),
    destroy: () =>
      parsedId.success ? deleteDeliverable(parsedId.data) : Promise.resolve(ok(true)),
  })
}

// Points ouverts

function collectOpenPointValues(formData: FormData): OpenPointFormState["values"] {
  return { text: stringField(formData, "text"), openedOn: stringField(formData, "openedOn") }
}

const openPointFailure = domainFailure<OpenPointInput, OpenPointFormMessage>

function mapOpenPointError(
  error: OpenPointError,
  values: OpenPointFormState["values"],
): DomainFailure<OpenPointFormState> {
  if (error.code === "opened_in_future") {
    return openPointFailure(values, { openedOn: ["Un point ne s'ouvre pas dans le futur"] }, null)
  }
  return openPointFailure(values, {}, itemMessage(error, "open_point_not_found"), true)
}

function saveOpenPoint<TValue>(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (data: OpenPointInput) => Promise<DomainResult<TValue, OpenPointError>>,
  successLogFields: (written: TValue) => Record<string, unknown>,
): Promise<OpenPointFormState> {
  const values = collectOpenPointValues(formData)

  return saveEntity<OpenPointInput, OpenPointFormState, TValue, OpenPointError>({
    actionName,
    events,
    schema: openPointInputSchema,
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
    (data) => updateOpenPoint(openPointId, data, zonedToday(new Date())),
    () => ({ id: openPointId }),
  )
}

const resolutionFailure = domainFailure<OpenPointResolution, OpenPointFormMessage>

export async function resolveOpenPointAction(
  id: string,
  _prevState: OpenPointResolutionFormState,
  formData: FormData,
): Promise<OpenPointResolutionFormState> {
  await getCurrentUser()

  const values = { resolution: stringField(formData, "resolution") }
  const parsedId = parseIdOrNotFound(
    workstreamOpenPointIdSchema,
    id,
    () => resolutionFailure(values, {}, "open_point_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const openPointId = parsedId.id

  return saveEntity<OpenPointResolution, OpenPointResolutionFormState, true, WorkstreamItemError>({
    actionName: "resolveOpenPoint",
    events: {
      success: "workstream_open_point:resolved",
      failure: "workstream_open_point:resolve_failed",
    },
    schema: openPointResolutionSchema,
    input: values,
    persist: (data) => resolveOpenPoint(openPointId, data, zonedToday(new Date())),
    successLogFields: () => ({ id: openPointId }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error) =>
      resolutionFailure(values, {}, itemMessage(error, "open_point_not_found"), true),
    ...formStateHandlers(values),
  })
}

export async function reopenOpenPointAction(id: string): Promise<OpenPointChangeState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamOpenPointIdSchema,
    id,
    () => changeFailure("open_point_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const openPointId = parsedId.id

  return changeEntity({
    actionName: "reopenOpenPoint",
    events: {
      success: "workstream_open_point:reopened",
      failure: "workstream_open_point:reopen_failed",
    },
    schema: NO_INPUT,
    input: {},
    persist: () => reopenOpenPoint(openPointId),
    successLogFields: () => ({ id: openPointId }),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: () => changeFailure("open_point_not_found", true),
  })
}

export async function deleteOpenPointAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  const parsedId = workstreamOpenPointIdSchema.safeParse(id)

  return deleteEntity<DeleteState, { code: "not_found" }>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteOpenPoint",
    events: {
      success: "workstream_open_point:deleted",
      failure: "workstream_open_point:delete_failed",
    },
    successLogFields: { id },
    exists: () => rowExists(prisma.workstreamOpenPoint, { id }),
    destroy: () => (parsedId.success ? deleteOpenPoint(parsedId.data) : Promise.resolve(ok(true))),
  })
}

// Notes

function collectNoteValues(formData: FormData): NoteFormState["values"] {
  return { date: stringField(formData, "date"), text: stringField(formData, "text") }
}

const noteFailure = domainFailure<NoteInput, NoteFormMessage>

function saveNote<TValue>(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (data: NoteInput) => Promise<DomainResult<TValue, WorkstreamItemError>>,
  successLogFields: (written: TValue) => Record<string, unknown>,
): Promise<NoteFormState> {
  const values = collectNoteValues(formData)

  return saveEntity<NoteInput, NoteFormState, TValue, WorkstreamItemError>({
    actionName,
    events,
    schema: noteInputSchema,
    input: values,
    persist,
    successLogFields: (_data, written) => successLogFields(written),
    invalidateCaches: invalidateMissionCaches,
    onDomainError: (error) => noteFailure(values, {}, itemMessage(error, "note_not_found"), true),
    ...formStateHandlers(values),
  })
}

export async function addNoteAction(
  rawWorkstreamId: string,
  _prevState: NoteFormState,
  formData: FormData,
): Promise<NoteFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamIdSchema,
    rawWorkstreamId,
    () => noteFailure(collectNoteValues(formData), {}, "workstream_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const workstreamId = parsedId.id

  return saveNote(
    "addNote",
    { success: "workstream_note:created", failure: "workstream_note:create_failed" },
    formData,
    (data) => addNote(workstreamId, data, zonedToday(new Date())),
    (written: { id: WorkstreamNoteId }) => ({ id: written.id, workstreamId }),
  )
}

export async function updateNoteAction(
  id: string,
  _prevState: NoteFormState,
  formData: FormData,
): Promise<NoteFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    workstreamNoteIdSchema,
    id,
    () => noteFailure(collectNoteValues(formData), {}, "note_not_found", true),
    invalidateMissionCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const noteId = parsedId.id

  return saveNote(
    "updateNote",
    { success: "workstream_note:updated", failure: "workstream_note:update_failed" },
    formData,
    (data) => updateNote(noteId, data),
    () => ({ id: noteId }),
  )
}

export async function deleteNoteAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  const parsedId = workstreamNoteIdSchema.safeParse(id)

  return deleteEntity<DeleteState, { code: "not_found" }>({
    ...deleteResult(invalidateMissionCaches),
    actionName: "deleteNote",
    events: { success: "workstream_note:deleted", failure: "workstream_note:delete_failed" },
    successLogFields: { id },
    exists: () => rowExists(prisma.workstreamNote, { id }),
    destroy: () => (parsedId.success ? deleteNote(parsedId.data) : Promise.resolve(ok(true))),
  })
}
