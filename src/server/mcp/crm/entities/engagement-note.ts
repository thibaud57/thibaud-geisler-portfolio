import "server-only"
import { z } from "zod"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { zonedToday } from "@/lib/date-time"
import { engagementNoteIdSchema, opportunityIdSchema } from "@/lib/ids"
import {
  addEngagementNote,
  deleteEngagementNote,
  updateEngagementNote,
} from "@/server/crm/engagement-journals"
import { dateColumnDay, noteView } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  findEngagementNoteForAdmin,
  findEngagementNotesForAdmin,
} from "@/server/queries/engagements"

import { OPPORTUNITY_ID_NOT_FOUND } from "../fields"
import { engagementErrorMessage } from "./engagement-journal"

const entityField = z
  .literal("engagement-note")
  .describe('Type of CRM record: always "engagement-note" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  text: z.string().trim().min(1).describe("Text of the note."),
  date: dateColumnDay({
    example: "2026-03-02",
    description: "Day of the note, YYYY-MM-DD. Today by default at creation.",
  }),
} as const

const createDataSchema = z
  .strictObject({
    opportunityId: opportunityIdSchema.describe(
      "Id of the accepted opportunity (status ACCEPTEE, any contract) the note belongs to. Get it from crm_search with the entity opportunity.",
    ),
    text: fieldShape.text,
    date: fieldShape.date.optional(),
  })
  .describe("Fields of the note to create. Only opportunityId and text are required.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      opportunityId: opportunityIdSchema.describe(
        "The opportunity whose engagement notes to list. Required.",
      ),
    })
    .describe("Filters. opportunityId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  engagementNoteIdSchema.describe(
    "Id of the note to update. Get it from crm_query (entity engagement-note) or crm_fetch (entity engagement-journal).",
  ),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  engagementNoteIdSchema.describe(
    "Id of the note to delete. Get it from crm_query (entity engagement-note).",
  ),
)

const WRITES = writeTexts(
  { prefix: "crm", key: "engagement_note", noun: "engagement note" },
  "Call crm_query with the entity engagement-note to check whether it was created before retrying.",
)

export const engagementNoteEntity = defineEntity({
  entity: "engagement-note",
  docs: {
    fetch: "For an engagement note: day, text and the id of its opportunity.",
    queryRow: "for an engagement note (filter opportunityId, required) id, day and text",
    querySort:
      "The notes of an engagement are sorted by day: asc (default) from the oldest, desc from the latest.",
    create:
      "For an engagement note: opportunityId and text are required, date defaults to today, and the engagement journal is created when the engagement has none.",
    update: "For an engagement note: fields (text, date).",
    delete: "An engagement note is named by its whole text.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const note = await findEngagementNoteForAdmin(engagementNoteIdSchema.parse(id))
    return note && noteView(note)
  },
  // Son seul libellé est son texte : la fiche reste sans nom
  async labelOf(id) {
    const note = await findEngagementNoteForAdmin(engagementNoteIdSchema.parse(id))
    return note && { label: null }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const notes = await findEngagementNotesForAdmin(filters.opportunityId)
    return pageOf(notes, { order, limit, offset }, noteView, { newestFirst: true })
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { opportunityId, ...input } = data
    return writeRecord({
      run: () => addEngagementNote(opportunityId, input, zonedToday(new Date())),
      ctx,
      texts: WRITES.create,
      logContext: { opportunityId },
      errorMessage: (error) => engagementErrorMessage(error, OPPORTUNITY_ID_NOT_FOUND),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: () => updateEngagementNote(id, fields),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: (error) =>
        engagementErrorMessage(error, notFoundMessage("crm", "engagement note")),
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "crm",
      entity: "engagement-note",
      id,
      label,
      current: async () => {
        const note = await findEngagementNoteForAdmin(id)
        return note && { label: note.text, refusal: null }
      },
      run: () => deleteEngagementNote(id),
      ctx,
      texts: WRITES.delete,
      errorMessage: (error) =>
        engagementErrorMessage(error, notFoundMessage("crm", "engagement note")),
      invalidate: revalidateAdminPages,
    }),
})
