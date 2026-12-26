import "server-only"
import { z } from "zod"

import { zonedToday } from "@/lib/date-time"
import { workstreamIdSchema, workstreamNoteIdSchema } from "@/lib/ids"
import { dateColumnDay, noteView } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { addNote, deleteNote, updateNote } from "@/server/missions/workstream-notes"
import {
  findWorkstreamItemForAdmin,
  findWorkstreamItemsForAdmin,
} from "@/server/queries/workstreams"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { pageOf } from "@/server/mcp/paging"
import { itemErrorMessage } from "../item-errors"
import { withId } from "../with-id"

const entityField = z
  .literal("workstream-note")
  .describe('Type of mission follow-up record: always "workstream-note" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  text: z.string().trim().min(1).describe("Text of the note."),
  date: dateColumnDay({
    example: "2027-03-02",
    description: "Day of the note, YYYY-MM-DD. Today by default at creation.",
  }),
} as const

const createDataSchema = z
  .strictObject({
    workstreamId: workstreamIdSchema.describe(
      "Id of the workstream. Get it from missions_query (entity workstream).",
    ),
    text: fieldShape.text,
    date: fieldShape.date.optional(),
  })
  .describe("Fields of the note to create. Only workstreamId and text are required.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      workstreamId: workstreamIdSchema.describe("The workstream whose notes to list. Required."),
    })
    .describe("Filters. workstreamId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  workstreamNoteIdSchema.describe("Id of the note to update. Get it from missions_fetch."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  workstreamNoteIdSchema.describe("Id of the note to delete. Get it from missions_fetch."),
)

const WRITES = writeTexts(
  { prefix: "missions", key: "workstream_note", noun: "note" },
  "Call missions_fetch on the workstream to check whether the note was created before retrying.",
)

export const workstreamNoteEntity = defineEntity({
  entity: "workstream-note",
  docs: {
    fetch: "For a note: day, text and the id of its workstream.",
    queryRow: "for a note (filter workstreamId, required) id, day and text",
    querySort:
      "The notes of a workstream are sorted by day: asc (default) from the oldest, desc from the latest.",
    create: "For a note: workstreamId and text are required, date defaults to today.",
    update: "For a note: fields (text, date).",
    delete: "A note is named by its whole text.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const note = await findWorkstreamItemForAdmin("workstream-note", id)
    return note && noteView(note)
  },
  // Son seul libellé est son texte : la fiche reste sans nom
  async labelOf(id) {
    const note = await findWorkstreamItemForAdmin("workstream-note", id)
    return note && { label: null }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const notes = await findWorkstreamItemsForAdmin("workstream-note", filters.workstreamId)
    return pageOf(notes, { order, limit, offset }, noteView, { newestFirst: true })
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { workstreamId, ...input } = data
    return writeRecord({
      run: () => addNote(workstreamId, input, zonedToday(new Date())),
      ctx,
      texts: WRITES.create,
      logContext: { workstreamId },
      errorMessage: (error) => itemErrorMessage(error, "note"),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: async () => withId(await updateNote(id, fields), id),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: (error) => itemErrorMessage(error, "note"),
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "missions",
      entity: "workstream-note",
      id,
      label,
      current: async () => {
        const item = await findWorkstreamItemForAdmin("workstream-note", id)
        return item && { label: item.text, refusal: null }
      },
      run: () => deleteNote(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
