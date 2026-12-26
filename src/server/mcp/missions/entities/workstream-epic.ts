import "server-only"
import { z } from "zod"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { workstreamEpicIdSchema, workstreamIdSchema } from "@/lib/ids"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { addEpic, deleteEpic, renameEpic } from "@/server/missions/workstream-epics"
import {
  findWorkstreamItemForAdmin,
  findWorkstreamItemsForAdmin,
} from "@/server/queries/workstreams"

import { itemErrorMessage } from "../item-errors"
import { withId } from "../with-id"

const entityField = z
  .literal("workstream-epic")
  .describe('Type of mission follow-up record: always "workstream-epic" here.')

// Les `.describe()` arrivent au modèle.
const nameField = z
  .string()
  .trim()
  .min(1)
  .describe("Name of the epic, unique in its workstream: the result it delivers, in a few words.")

const createDataSchema = z
  .strictObject({
    workstreamId: workstreamIdSchema.describe(
      "Id of the workstream. Get it from missions_query (entity workstream).",
    ),
    name: nameField,
  })
  .describe("Fields of the epic to create. Both are required.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      workstreamId: workstreamIdSchema.describe("The workstream whose epics to list. Required."),
    })
    .describe("Filters. workstreamId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  workstreamEpicIdSchema.describe("Id of the epic to rename. Get it from missions_fetch."),
  z.strictObject({ name: nameField }).describe("The new name of the epic."),
)

const deleteSchema = deleteSchemaOf(
  entityField,
  workstreamEpicIdSchema.describe("Id of the epic to delete. Get it from missions_fetch."),
)

const WRITES = writeTexts(
  { prefix: "missions", key: "workstream_epic", noun: "epic" },
  "Call missions_fetch on the workstream to check whether the epic was created before retrying.",
)

export const workstreamEpicEntity = defineEntity({
  entity: "workstream-epic",
  docs: {
    fetch:
      "For an epic: name and the id of its workstream; its tasks are read with the workstream.",
    queryRow: "for an epic (filter workstreamId, required) id and name",
    querySort: "The epics of a workstream are listed from the most recent.",
    create:
      "For an epic: workstreamId and name are required. Create it first, then its tasks with its epicId.",
    update: "For an epic: fields.name renames it.",
    delete: "An epic is named by its name. Its tasks stay in the workstream, without an epic.",
  },
  search: () => Promise.resolve([]),
  fetch: (id) => findWorkstreamItemForAdmin("workstream-epic", id),
  async labelOf(id) {
    const epic = await findWorkstreamItemForAdmin("workstream-epic", id)
    return epic && { label: epic.name }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const epics = await findWorkstreamItemsForAdmin("workstream-epic", filters.workstreamId)
    return pageOf(epics, { order, limit, offset }, (epic) => epic)
  },
  createSchema,
  create: ({ data: { workstreamId, name } }, ctx) =>
    writeRecord({
      run: () => addEpic(workstreamId, { name }),
      ctx,
      texts: WRITES.create,
      logContext: { workstreamId },
      errorMessage: (error) => itemErrorMessage(error, "epic"),
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: async () => withId(await renameEpic(id, fields), id),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: (error) => itemErrorMessage(error, "epic"),
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "missions",
      entity: "workstream-epic",
      id,
      label,
      current: async () => {
        const epic = await findWorkstreamItemForAdmin("workstream-epic", id)
        return epic && { label: epic.name, refusal: null }
      },
      run: () => deleteEpic(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
