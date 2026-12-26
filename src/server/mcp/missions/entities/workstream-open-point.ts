import "server-only"
import { z } from "zod"

import { zonedToday } from "@/lib/date-time"
import { workstreamIdSchema, workstreamOpenPointIdSchema } from "@/lib/ids"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  addOpenPoint,
  deleteOpenPoint,
  reopenOpenPoint,
  resolveOpenPoint,
  updateOpenPoint,
} from "@/server/missions/workstream-open-points"
import {
  findWorkstreamItemForAdmin,
  findWorkstreamItemsForAdmin,
} from "@/server/queries/workstreams"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { pageOf } from "@/server/mcp/paging"
import { openPointView } from "../views"
import { itemErrorMessage } from "../item-errors"
import { withId } from "../with-id"

const entityField = z
  .literal("workstream-open-point")
  .describe('Type of mission follow-up record: always "workstream-open-point" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  text: z.string().trim().min(1).describe("Text of the open point."),
  resolved: z
    .boolean()
    .describe("true resolves the point today, false reopens it. Send it without text."),
  resolution: z
    .string()
    .trim()
    .min(1, "Pass null to resolve without a resolution text.")
    .nullable()
    .describe("How the point was resolved. Only with resolved: true."),
} as const

const createDataSchema = z
  .strictObject({
    workstreamId: workstreamIdSchema.describe(
      "Id of the workstream. Get it from missions_query (entity workstream).",
    ),
    text: fieldShape.text,
    openedOn: dateColumnDay({
      example: "2027-03-02",
      description: "Day the point was opened, YYYY-MM-DD, never in the future. Today by default.",
    }).optional(),
  })
  .describe("Fields of the open point to create. Only workstreamId and text are required.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .superRefine((fields, ctx) => {
    if (fields.resolved !== undefined && fields.text !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["text"],
        message:
          "resolved changes the state of the point on its own: send it without text, then change the text in a second call.",
      })
    }
    if (fields.resolution !== undefined && fields.resolved !== true) {
      ctx.addIssue({
        code: "custom",
        path: ["resolution"],
        message: "resolution goes with resolved: true: add it, or drop resolution.",
      })
    }
  })
  .describe("Fields to change: text, or resolved (with an optional resolution), never both.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      workstreamId: workstreamIdSchema.describe(
        "The workstream whose open points to list. Required.",
      ),
    })
    .describe("Filters. workstreamId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  workstreamOpenPointIdSchema.describe(
    "Id of the open point to update. Get it from missions_fetch.",
  ),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  workstreamOpenPointIdSchema.describe(
    "Id of the open point to delete. Get it from missions_fetch.",
  ),
)

const WRITES = writeTexts(
  { prefix: "missions", key: "workstream_open_point", noun: "open point" },
  "Call missions_fetch on the workstream to check whether the open point was created before retrying.",
)

export const workstreamOpenPointEntity = defineEntity({
  entity: "workstream-open-point",
  docs: {
    fetch:
      "For an open point: text, opening day, resolution day and text, and the id of its workstream.",
    queryRow:
      "for an open point (filter workstreamId, required) id, text, opening and resolution days",
    querySort: "The open points of a workstream are listed in creation order.",
    create: "For an open point: workstreamId and text are required, openedOn defaults to today.",
    update:
      "For an open point: fields.text, or fields.resolved true (with an optional resolution) to resolve it today, or fields.resolved false to reopen it.",
    delete: "An open point is named by its whole text.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const point = await findWorkstreamItemForAdmin("workstream-open-point", id)
    return point && openPointView(point)
  },
  async labelOf(id) {
    const point = await findWorkstreamItemForAdmin("workstream-open-point", id)
    return point && { label: point.text }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const points = await findWorkstreamItemsForAdmin("workstream-open-point", filters.workstreamId)
    return pageOf(points, { order, limit, offset }, openPointView)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { workstreamId, ...input } = data
    return writeRecord({
      run: () => addOpenPoint(workstreamId, input, zonedToday(new Date())),
      ctx,
      texts: WRITES.create,
      logContext: { workstreamId },
      errorMessage: (error) => itemErrorMessage(error, "open point"),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const today = zonedToday(new Date())
    const { resolved, resolution, text } = fields
    return writeRecord({
      run: async () => {
        if (resolved === true) {
          return withId(await resolveOpenPoint(id, { resolution: resolution ?? null }, today), id)
        }
        if (resolved === false) return withId(await reopenOpenPoint(id), id)
        return withId(await updateOpenPoint(id, { text }, today), id)
      },
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: (error) => itemErrorMessage(error, "open point"),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "missions",
      entity: "workstream-open-point",
      id,
      label,
      current: async () => {
        const item = await findWorkstreamItemForAdmin("workstream-open-point", id)
        return item && { label: item.text, refusal: null }
      },
      run: () => deleteOpenPoint(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
