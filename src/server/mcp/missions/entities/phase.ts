import "server-only"
import { z } from "zod"

import { assertNever } from "@/lib/assert-never"
import {
  companyIdSchema,
  contractDocumentIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
} from "@/lib/ids"
import { isHalfDay, POSTGRES_INT_MAX } from "@/lib/schemas/fields"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  createMissionPhase,
  deleteMissionPhase,
  updateMissionPhase,
  type MissionPhaseHeldCode,
  type MissionPhaseWriteError,
} from "@/server/missions/phases"
import { findMissionForAdmin, findMissionPhaseForAdmin } from "@/server/queries/missions"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { pageOf } from "@/server/mcp/paging"
import { phaseView } from "../views"

const entityField = z
  .literal("phase")
  .describe('Type of mission follow-up record: always "phase" here.')

const phaseDay = (description: string) => dateColumnDay({ example: "2027-01-04", description })

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  label: z.string().trim().min(1).describe('Label of the phase (e.g. "BDC T1").'),
  contractorId: companyIdSchema.describe(
    "Id of the company that contracts the phase (the client or its intermediary). Get it from crm_search with the entity company.",
  ),
  startDate: phaseDay("First day of the phase, YYYY-MM-DD."),
  endDate: phaseDay("Last day of the phase, YYYY-MM-DD, not before startDate."),
  dailyRate: z
    .number()
    .int()
    .min(1)
    .max(POSTGRES_INT_MAX)
    .describe("Daily rate in euros, a positive integer."),
  soldDays: z
    .number()
    .min(0.5)
    .refine(isHalfDay, "Sold days count by half day.")
    .describe("Sold days, by half day, at least 0.5."),
  documentId: contractDocumentIdSchema
    .nullable()
    .describe(
      "Id of an existing contract document of the contractor (its id is in the document of a phase read with missions_fetch). null for no document. A new document is created in the admin.",
    ),
} as const

const createDataSchema = z
  .strictObject({
    missionId: opportunityIdSchema.describe(
      "Id of the mission (its accepted opportunity). Get it from missions_search.",
    ),
    ...fieldShape,
    documentId: fieldShape.documentId.default(null),
  })
  .describe("Fields of the phase to create. documentId is optional.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears documentId.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      missionId: opportunityIdSchema.describe("The mission whose phases to list. Required."),
    })
    .describe("Filters. missionId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  missionPhaseIdSchema.describe("Id of the phase to update. Get it from missions_fetch."),
  updateFieldsSchema,
)

function phaseDeleteErrorMessage(code: MissionPhaseHeldCode): string {
  switch (code) {
    case "has_activity_reports":
      return "This phase still has reports. Move each one to another phase with missions_update (phaseId) or delete it first with missions_delete, then call the tool again."
    case "has_invoices":
      return "This phase still has invoices. Delete them first with comptabilite_delete (entity invoice) or in the admin, then call the tool again."
    default:
      return assertNever(code)
  }
}

function phaseErrorMessage(error: MissionPhaseWriteError): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("missions", "mission or phase")
    case "opportunity_not_accepted":
      return "This opportunity is not a freelance mission (status ACCEPTEE and contract FREELANCE), so it has no phases. If it is one, fix its status or its contract with crm_update, then call the tool again."
    case "contractor_not_found":
      return "No company has this contractorId. Call crm_search with the entity company to find the right id, then call the tool again."
    case "document_not_found":
      return "No contract document has this documentId. Read the id in the document of a phase with missions_fetch, or send null for no document, then call the tool again."
    case "document_other_contractor":
      return "This contract document belongs to another company than the contractor of the phase. Pick a document of the contractor, or send null, then call the tool again."
    case "phase_overlap":
      return "This phase overlaps another phase of the mission (phase_overlap). Call missions_fetch on the mission to read the dates of its phases, then send dates that do not overlap."
    case "invalid_period":
      return "endDate cannot be before startDate. Correct one of the two dates: on an update that sends only one of them, the stored date counts."
    case "activity_reports_outside_period":
      return "A report of this phase would fall outside the new dates. Keep dates that cover each report month (missions_query with the entity activity-report lists them), or move the report to another phase first with missions_update (phaseId)."
    case "stale":
      return "The phase changed in the meantime. Call missions_fetch to read it, then call the tool again."
    default:
      return assertNever(error)
  }
}

const deleteSchema = deleteSchemaOf(
  entityField,
  missionPhaseIdSchema.describe("Id of the phase to delete. Get it from missions_fetch."),
)

const WRITES = writeTexts(
  { prefix: "missions", key: "phase", noun: "phase" },
  "Call missions_fetch on the mission to check whether the phase was created before retrying.",
)

export const phaseEntity = defineEntity({
  entity: "phase",
  docs: {
    fetch:
      "For a phase: label, dates, daily rate, sold and consumed days, amount, status, contracting company and its contract document (id, kind, reference, signing day, file name).",
    queryRow:
      "for a phase (filter missionId, required) id, label, dates, daily rate, sold and consumed days, contractor and document",
    querySort: "The phases of a mission are listed by start date.",
    create:
      "For a phase: label, contractorId, startDate, endDate, dailyRate and soldDays are required with the missionId. The mission must be accepted, the dates must not overlap another phase, and an existing contract document of the contractor can be attached with documentId. The file of a document is deposited with missions_upload.",
    delete:
      "A phase is named by its label, and refused while it has reports (move each one to another phase with missions_update (phaseId) or delete it first) or invoices (deleted with comptabilite_delete or in the admin).",
    update:
      "For a phase: the same rules as at creation apply, checked against its stored values when you send one field only. Changing the dates is refused when a report would fall outside them.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const phase = await findMissionPhaseForAdmin(missionPhaseIdSchema.parse(id), new Date())
    return phase && { ...phaseView(phase), missionId: phase.opportunityId }
  },
  async labelOf(id) {
    const phase = await findMissionPhaseForAdmin(missionPhaseIdSchema.parse(id), new Date())
    return phase && { label: phase.label }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const mission = await findMissionForAdmin(filters.missionId, new Date())
    const phases = mission?.phases ?? []
    return pageOf(phases, { order, limit, offset }, phaseView)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { missionId, ...input } = data
    return writeRecord({
      run: () => createMissionPhase(missionId, input),
      ctx,
      texts: WRITES.create,
      logContext: { missionId },
      errorMessage: phaseErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: () => updateMissionPhase(id, fields),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: phaseErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "missions",
      entity: "phase",
      id,
      label,
      current: async () => {
        const phase = await findMissionPhaseForAdmin(id, new Date())
        return phase && { label: phase.label, refusal: null }
      },
      run: () => deleteMissionPhase(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
      errorMessage: ({ code }) => phaseDeleteErrorMessage(code),
    }),
})
