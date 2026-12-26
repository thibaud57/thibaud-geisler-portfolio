import "server-only"
import { z } from "zod"

import { zonedToday } from "@/lib/date-time"
import { workstreamEpicIdSchema, workstreamIdSchema, workstreamTaskIdSchema } from "@/lib/ids"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { addTask, deleteTask, setTaskDone, updateTask } from "@/server/missions/workstream-tasks"
import {
  findWorkstreamItemForAdmin,
  findWorkstreamItemsForAdmin,
} from "@/server/queries/workstreams"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { pageOf } from "@/server/mcp/paging"
import { taskView } from "../views"
import { itemErrorMessage } from "../item-errors"
import { withId } from "../with-id"

const entityField = z
  .literal("workstream-task")
  .describe('Type of mission follow-up record: always "workstream-task" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  label: z.string().trim().min(1).describe("Label of the task."),
  epicId: workstreamEpicIdSchema
    .nullable()
    .describe(
      "Id of the epic of the task, one of the same workstream (missions_fetch on the workstream lists them). null: no epic.",
    ),
  done: z
    .boolean()
    .describe(
      "true checks the task (its date is today, kept if it was already checked), false unchecks it. Send it alone.",
    ),
} as const

const createDataSchema = z
  .strictObject({
    workstreamId: workstreamIdSchema.describe(
      "Id of the workstream. Get it from missions_query (entity workstream).",
    ),
    label: fieldShape.label,
    epicId: fieldShape.epicId.default(null),
  })
  .describe("Fields of the task to create. Only workstreamId and label are required.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .superRefine((fields, ctx) => {
    if (fields.done !== undefined && Object.keys(fields).length > 1) {
      ctx.addIssue({
        code: "custom",
        path: ["done"],
        message:
          "done checks or unchecks the task on its own: send it alone, then change the other fields in a second call.",
      })
    }
  })
  .describe("Fields to change, or done alone. A field left out stays unchanged.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      workstreamId: workstreamIdSchema.describe("The workstream whose tasks to list. Required."),
    })
    .describe("Filters. workstreamId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  workstreamTaskIdSchema.describe("Id of the task to update. Get it from missions_fetch."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  workstreamTaskIdSchema.describe("Id of the task to delete. Get it from missions_fetch."),
)

const WRITES = writeTexts(
  { prefix: "missions", key: "workstream_task", noun: "task" },
  "Call missions_fetch on the workstream to check whether the task was created before retrying.",
)

export const workstreamTaskEntity = defineEntity({
  entity: "workstream-task",
  docs: {
    fetch: "For a task: label, epic, check day and the id of its workstream.",
    queryRow: "for a task (filter workstreamId, required) id, label, epic and check day",
    querySort: "The tasks of a workstream are listed in creation order.",
    create: "For a task: workstreamId and label are required, epicId is optional.",
    update: "For a task: fields (label, epicId), or done alone to check or uncheck it.",
    delete: "A task is named by its label.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const task = await findWorkstreamItemForAdmin("workstream-task", id)
    return task && taskView(task)
  },
  async labelOf(id) {
    const task = await findWorkstreamItemForAdmin("workstream-task", id)
    return task && { label: task.label }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const tasks = await findWorkstreamItemsForAdmin("workstream-task", filters.workstreamId)
    return pageOf(tasks, { order, limit, offset }, taskView)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { workstreamId, ...input } = data
    return writeRecord({
      run: () => addTask(workstreamId, input),
      ctx,
      texts: WRITES.create,
      logContext: { workstreamId },
      errorMessage: (error) => itemErrorMessage(error, "task"),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { done, ...patch } = fields
    return writeRecord({
      run: async () =>
        withId(
          done === undefined
            ? await updateTask(id, patch)
            : await setTaskDone(id, done, zonedToday(new Date())),
          id,
        ),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: (error) => itemErrorMessage(error, "task"),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "missions",
      entity: "workstream-task",
      id,
      label,
      current: async () => {
        const item = await findWorkstreamItemForAdmin("workstream-task", id)
        return item && { label: item.label, refusal: null }
      },
      run: () => deleteTask(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
