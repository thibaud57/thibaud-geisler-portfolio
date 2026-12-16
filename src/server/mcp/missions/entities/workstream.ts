import "server-only"
import { z } from "zod"

import { WorkstreamPriority, WorkstreamStatus, WorkstreamType } from "@/generated/prisma/browser"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { dateColumnIsoDay, zonedToday } from "@/lib/date-time"
import { opportunityIdSchema, workstreamIdSchema, type WorkstreamId } from "@/lib/ids"
import { WORKSTREAM_DETAILS_TEMPLATE } from "@/lib/missions/workstreams"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, fileCascade, joinHint, presentCascade } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaOf } from "@/server/mcp/update-input"
import {
  createWorkstream,
  deleteWorkstream,
  replaceWorkstreamDetailsSection,
  setWorkstreamStatus,
  updateWorkstream,
  type WorkstreamError,
} from "@/server/missions/workstreams"
import {
  linkWorkstreams,
  unlinkWorkstreams,
  type WorkstreamLinkError,
} from "@/server/missions/workstream-links"
import type { NotFound } from "@/server/result"
import {
  findMissionWorkstreamsForAdmin,
  findWorkstreamForAdmin,
  findWorkstreamItemsInPeriod,
  findWorkstreamSearchRows,
} from "@/server/queries/workstreams"

import { detailsErrorMessage } from "../../crm/fields"
import { workstreamRefusal } from "../delete-refusals"
import { revalidateMissionPages } from "../invalidate"
import { pageOf } from "../paging"
import { deliverableView, noteView, openPointView, workstreamView } from "../views"
import { withId } from "../with-id"

const entityField = z
  .literal("workstream")
  .describe('Type of mission follow-up record: always "workstream" here.')

const workstreamDay = (description: string) => dateColumnDay({ example: "2027-01-04", description })

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  title: z.string().trim().min(1).describe("Title of the workstream."),
  status: z
    .enum(WorkstreamStatus)
    .describe(
      `Status: ${Object.values(WorkstreamStatus).join(", ")}. Default at creation: BACKLOG.`,
    ),
  priority: z.enum(WorkstreamPriority).describe("Priority of the workstream."),
  types: z
    .array(z.enum(WorkstreamType))
    .min(1)
    .describe("Types of work of the workstream, at least one (e.g. ARCHITECTURE)."),
  estimatedDays: z
    .number()
    .min(0)
    .refine((days) => Number.isInteger(days * 2), "Estimated days count by half day.")
    .nullable()
    .describe("Estimate in days, by half day. null clears it."),
  takenOn: workstreamDay("Day the workstream was taken, YYYY-MM-DD. Today by default."),
  details: z
    .string()
    .trim()
    .min(1, "Pass null to clear the details.")
    .nullable()
    .describe(
      'Whole Details text in markdown, sections introduced by "# " headings. To change one section only, use detailsSection instead. null clears it.',
    ),
} as const

const createDataSchema = z
  .strictObject({
    missionId: opportunityIdSchema.describe(
      "Id of the mission (its accepted opportunity). Get it from missions_search.",
    ),
    title: fieldShape.title,
    priority: fieldShape.priority,
    types: fieldShape.types,
    status: fieldShape.status.optional(),
    estimatedDays: fieldShape.estimatedDays.default(null),
    takenOn: fieldShape.takenOn.optional(),
    details: fieldShape.details
      .optional()
      .describe(
        "Whole Details text in markdown. Omit it to get the standard section template (Contexte, ...). null creates the workstream without Details.",
      ),
  })
  .describe("Fields of the workstream to create. Required: missionId, title, priority and types.")

const updateFieldsSchema = z
  .strictObject({
    ...fieldShape,
    link: workstreamIdSchema.describe(
      "Id of another workstream of the same mission to link to this one. Send it alone.",
    ),
    unlink: workstreamIdSchema.describe(
      "Id of a linked workstream to unlink from this one. Send it alone.",
    ),
  })
  .partial()
  .superRefine((fields, ctx) => {
    const writesLinks = fields.link !== undefined || fields.unlink !== undefined
    if (writesLinks && Object.keys(fields).length > 1) {
      ctx.addIssue({
        code: "custom",
        path: [fields.link === undefined ? "unlink" : "link"],
        message:
          "link and unlink write a link on their own: send one of them alone, then change the other fields in a second call.",
      })
    }
  })
  .describe(
    "Fields to change, or link alone, or unlink alone. A field left out stays unchanged, null clears estimatedDays and details.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      missionId: opportunityIdSchema.describe("The mission whose workstreams to list. Required."),
      status: fieldShape.status.optional().describe("Only this status."),
      period: z
        .strictObject({
          from: workstreamDay("First day of the period, YYYY-MM-DD."),
          to: workstreamDay("Last day of the period, YYYY-MM-DD, included."),
        })
        .refine(({ from, to }) => from <= to, "from must not be after to.")
        .optional()
        .describe(
          "Instead of the workstreams, the notes, the deliverables advanced and the open points of each workstream within this period.",
        ),
    })
    .describe("Filters. missionId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaOf(
  entityField,
  workstreamIdSchema.describe("Id of the workstream to update. Get it from missions_fetch."),
  updateFieldsSchema,
).superRefine((value, ctx) => {
  if (value.fields !== undefined && value.detailsSection !== undefined) {
    ctx.addIssue({
      code: "custom",
      path: ["detailsSection"],
      message:
        "detailsSection writes the Details on its own: send it without fields, then change the fields in a second call.",
    })
  }
})

type WorkstreamUpdateError = WorkstreamError | WorkstreamLinkError | NotFound

function workstreamErrorMessage(error: WorkstreamUpdateError): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("missions", "workstream")
    case "opportunity_not_accepted":
      return "This opportunity is not accepted, so it has no workstreams. Set its status to ACCEPTEE with crm_update, then call the tool again."
    case "stale":
      return "The workstream changed in the meantime. Call missions_fetch to read it, then call the tool again."
    case "no_details":
    case "section_not_found":
      return detailsErrorMessage(error, "workstream")
    case "self_link":
      return "A workstream cannot be linked to itself. Send the id of another workstream of the mission."
    case "link_other_mission":
      return "Both workstreams must belong to the same mission. Read the workstreams of the mission with missions_query (entity workstream, filters.missionId), then call the tool again."
    case "already_linked":
      return "These two workstreams are already linked. Nothing to change."
    default:
      return assertNever(error)
  }
}

const deleteSchema = deleteSchemaOf(
  entityField,
  workstreamIdSchema.describe("Id of the workstream to delete. Get it from missions_search."),
)

const WRITES = writeTexts(
  { prefix: "missions", key: "workstream", noun: "workstream" },
  "Call missions_query with the entity workstream to check whether it was created before retrying.",
)

const today = () => zonedToday(new Date())

export const workstreamEntity = defineEntity({
  entity: "workstream",
  docs: {
    search: '"mission client · status" for a workstream (found by its title)',
    fetch:
      "For a workstream: status, priority, types, estimate, Details, task progress, its tasks, deliverables, open and resolved points, notes (latest first) and linked workstreams. Read it before changing or deleting one of its items.",
    queryRow:
      "for a workstream (filter missionId, required) id, title, status, priority, types, task progress and open points count; with filters.period, the notes, advanced deliverables and open points of the period per workstream",
    querySort: "The workstreams of a mission are listed by priority then take date.",
    create:
      "For a workstream: missionId, title, priority and at least one type are required, the status defaults to BACKLOG and the Details get the standard template unless you send your own.",
    update:
      "For a workstream: fields (status alone moves it on the board), or detailsSection alone to fill one section of the Details, or fields.link alone to link another workstream of the mission, or fields.unlink alone.",
    delete:
      "A workstream is named by its title and refused when it holds tasks, deliverables, notes or open points: set it ABANDONNE with missions_update instead. An empty workstream is deleted with its links.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const workstreams = await findWorkstreamSearchRows()
    return workstreams
      .filter((workstream) => matchesSearch(needle, workstream.title))
      .map((workstream) => ({
        entity: "workstream" as const,
        id: workstream.id,
        label: workstream.title,
        hint: joinHint(workstream.missionTitle, workstream.status),
      }))
  },
  async fetch(id) {
    const workstream = await findWorkstreamForAdmin(workstreamIdSchema.parse(id))
    return workstream && workstreamView(workstream)
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const { missionId, status, period } = filters
    if (period !== undefined) {
      const items = await findWorkstreamItemsInPeriod(missionId, {
        startDate: period.from,
        endDate: period.to,
      })
      return {
        rows: items.slice(offset, offset + limit).map((item) => ({
          workstreamId: item.workstreamId,
          title: item.title,
          notes: item.notes.map(noteView),
          deliverables: item.deliverables.map(deliverableView),
          openPoints: item.openPoints.map(openPointView),
        })),
        total: items.length,
      }
    }

    const workstreams = (await findMissionWorkstreamsForAdmin(missionId)).filter(
      (workstream) => status === undefined || workstream.status === status,
    )
    return pageOf(workstreams, { order, limit, offset }, (workstream) => ({
      ...workstream,
      takenOn: dateColumnIsoDay(workstream.takenOn),
    }))
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { missionId, details, ...rest } = data
    return writeRecord({
      run: () =>
        createWorkstream(
          missionId,
          { ...rest, details: details === undefined ? WORKSTREAM_DETAILS_TEMPLATE : details },
          today(),
        ),
      ctx,
      texts: WRITES.create,
      logContext: { missionId },
      errorMessage: workstreamErrorMessage,
      invalidate: revalidateMissionPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {}, detailsSection }, ctx) => {
    const { link, unlink, ...patch } = fields
    const run = async () => {
      if (detailsSection !== undefined) {
        return withId(await replaceWorkstreamDetailsSection(id, detailsSection), id)
      }
      if (link !== undefined) return withId(await linkWorkstreams(id, link), id)
      if (unlink !== undefined) return withId(await unlinkWorkstreams(id, unlink), id)
      const { status } = patch
      return status !== undefined && Object.keys(patch).length === 1
        ? withId(await setWorkstreamStatus(id, status), id)
        : updateWorkstream(id, patch)
    }
    return writeRecord<{ id: WorkstreamId }, WorkstreamUpdateError>({
      run,
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: workstreamErrorMessage,
      invalidate: revalidateMissionPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "missions",
      entity: "workstream",
      id,
      label,
      current: async () => {
        const workstream = await findWorkstreamForAdmin(id)
        return (
          workstream && {
            label: workstream.title,
            refusal: workstreamRefusal({
              taskCount: workstream.taskGroups.flatMap(({ items }) => items).length,
              deliverableCount: workstream.deliverableGroups.flatMap(({ items }) => items).length,
              openPointCount: workstream.openPoints.length + workstream.resolvedPoints.length,
              noteCount: workstream.notes.length,
            }),
          }
        )
      },
      run: () => deleteWorkstream(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateMissionPages,
      cascade: ({ linkedWorkstreamIds, removedFiles }) =>
        presentCascade([
          { entity: "workstream-link", ids: linkedWorkstreamIds },
          ...fileCascade(removedFiles),
        ]),
    }),
})
