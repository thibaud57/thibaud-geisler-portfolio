import "server-only"
import { z } from "zod"

import { assertNever } from "@/lib/assert-never"
import { toMonthValue } from "@/lib/crm/opportunities"
import {
  activityReportIdSchema,
  missionPhaseIdSchema,
  opportunityIdSchema,
  personIdSchema,
} from "@/lib/ids"
import type { ReportSectionError } from "@/lib/missions/report-sections"
import { isHalfDay, MAX_WORKED_DAYS } from "@/lib/schemas/fields"
import { START_MONTH_PATTERN, startMonthToDate } from "@/lib/schemas/opportunity"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, fileCascade } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import {
  byId,
  deleteRecord,
  notFoundMessage,
  toolError,
  writeRecord,
  writeTexts,
} from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  createActivityReport,
  deleteActivityReport,
  replaceActivityReportSection,
  updateActivityReport,
  type ActivityReportError,
} from "@/server/missions/activity-reports"
import { findMissionForAdmin, findMissionReportForAdmin } from "@/server/queries/missions"

import { activityReportRefusal } from "../delete-refusals"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { pageOf } from "@/server/mcp/paging"
import { reportSummaryView, reportView } from "../views"
import { withId } from "../with-id"

const entityField = z
  .literal("activity-report")
  .describe('Type of mission follow-up record: always "activity-report" here.')

const workedDays = z
  .number()
  .min(0)
  .max(MAX_WORKED_DAYS)
  .refine(isHalfDay, "Worked days count by half day.")
  .describe(`Worked days of the month, by half day, 0 to ${MAX_WORKED_DAYS}.`)

const recipientIds = z
  .array(personIdSchema)
  .describe(
    "Complete list of the contacts the report goes to: they replace the current ones. Each is a contact of the client, the intermediary or a contractor of the mission, who did not opt out.",
  )

const fieldShape = {
  workedDays,
  sentAt: dateColumnDay({
    example: "2027-04-02",
    description: "Day the report was sent, YYYY-MM-DD. null clears it (the report is unsent).",
  }).nullable(),
  content: z
    .string()
    .trim()
    .min(1, "Pass null to clear the content.")
    .nullable()
    .describe("Whole content of the report in markdown. null clears it."),
  phaseId: missionPhaseIdSchema.describe("Id of the phase of the mission that covers the month."),
  recipientIds,
  reportSection: z
    .strictObject({
      heading: z
        .string()
        .trim()
        .min(1)
        .describe(
          'Title of the section, without the "#": a top-level section of the template ("Présence", "Prestations réalisées", "Avancement", "Points & besoins", the leading emoji is optional) or a week ("Semaine 10").',
        ),
      content: z.string().describe("New body of the section in markdown, without its heading."),
    })
    .describe(
      "Replace the body of one section of the content, the others stay untouched. A week missing from the content is inserted in order. Send it alone, without any other field.",
    ),
} as const

const createDataSchema = z
  .strictObject({
    missionId: opportunityIdSchema.describe(
      "Id of the mission (its accepted opportunity). Get it from missions_search.",
    ),
    month: z
      .string()
      .trim()
      .regex(START_MONTH_PATTERN, "Expected a month as YYYY-MM (e.g. 2027-03).")
      .describe("Month of the report, YYYY-MM (e.g. 2027-03), covered by the phase."),
    phaseId: fieldShape.phaseId,
    workedDays: fieldShape.workedDays,
    recipientIds: recipientIds
      .optional()
      .describe(
        "Contacts the report goes to. Omit it to take those of the previous report of the mission.",
      ),
  })
  .describe("Fields of the report to create. recipientIds is optional.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .superRefine((fields, ctx) => {
    if (fields.reportSection !== undefined && Object.keys(fields).length > 1) {
      ctx.addIssue({
        code: "custom",
        path: ["reportSection"],
        message:
          "reportSection writes the content on its own: send it alone, then change the other fields in a second call.",
      })
    }
  })
  .describe(
    "Fields to change, or reportSection alone. A field left out stays unchanged, null clears sentAt and content.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      missionId: opportunityIdSchema.describe("The mission whose reports to list. Required."),
    })
    .describe("Filters. missionId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  activityReportIdSchema.describe("Id of the report to update. Get it from missions_fetch."),
  updateFieldsSchema,
)

function reportErrorMessage(error: ActivityReportError | ReportSectionError): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("missions", "mission or report")
    case "opportunity_not_accepted":
      return "This opportunity is not a freelance mission (status ACCEPTEE and contract FREELANCE), so it has no reports. If it is one, fix its status or its contract with crm_update, then call the tool again."
    case "month_taken":
      return "A report already exists for this month on this mission. List them with missions_query (entity activity-report), then update that one."
    case "month_invoiced":
      return "This report is invoiced: its invoice follows the mission and the month, so the month cannot change. The owner deletes the invoice first."
    case "phase_not_in_mission":
      return "This phase belongs to another mission. Read the phases of the mission with missions_fetch, then send one of them."
    case "phase_outside_month":
      return "The phase does not cover this month. Read the dates of the phases with missions_fetch, then send the phase that covers it."
    case "recipient_not_candidate":
      return "A recipient is not a contact of the client, the intermediary or a contractor of this mission, or opted out. Read the recipients of a previous report with missions_fetch, or find a contact with crm_search, then call the tool again."
    case "stale":
      return "The report changed in the meantime. Call missions_fetch to read it, then call the tool again."
    case "section_not_found":
      return 'No section of the report matches reportSection.heading. Use a section of the template ("Présence", "Prestations réalisées", "Avancement", "Points & besoins") or a week ("Semaine 10"). Call missions_fetch to read the content.'
    case "week_not_in_month":
      return "That week is not a work week of the month of the report. Use a week number of this month (the weeks already written are in the content read with missions_fetch)."
    default:
      return assertNever(error)
  }
}

const deleteSchema = deleteSchemaOf(
  entityField,
  activityReportIdSchema.describe("Id of the report to delete. Get it from missions_fetch."),
)

const UNSEND_REFUSAL =
  "This report was sent, and a sent report is kept for 10 years: its sentAt cannot be cleared by an agent, or it could then be deleted. Leave it as is; the owner reopens a sent report from the admin."

const RECIPIENTS_REFUSAL =
  "This report was sent: its recipients attest to whom it went and cannot be changed by an agent. Leave them as is; the owner changes them from the admin."

const WRITES = writeTexts(
  { prefix: "missions", key: "activity_report", noun: "activity report" },
  "Call missions_query with the entity activity-report to check whether it was created before retrying.",
)

export const activityReportEntity = defineEntity({
  entity: "activity-report",
  docs: {
    fetch:
      "For an activity report (CRA): month, phase, worked days, sending day, content, recipients and its report tools (deposited with their file name, or missing until the report is sent).",
    queryRow:
      "for a report (filter missionId, required) id, month, phase, worked days and sending day",
    querySort:
      "The reports of a mission are sorted by month: asc (default) from the oldest, desc from the most recent.",
    create:
      "For an activity report: missionId, month, phaseId and workedDays are required. The phase must cover the month, a month has one report per mission, and recipientIds defaults to the recipients of the previous report. Fill its content with missions_update.",
    delete:
      "A report is named by its month (YYYY-MM) and refused once it was sent (a sent report is kept for 10 years). An unsent report is deleted with its documents.",
    update:
      "For an activity report: send fields (workedDays, sentAt, content, phaseId, recipientIds, at least one), or reportSection alone to replace one section of the content. A week missing from the content is inserted in order, a section title missing from the template is refused. The file of a report tool is deposited with missions_upload.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const report = await findMissionReportForAdmin(activityReportIdSchema.parse(id), new Date())
    return report && { ...reportView(report), missionId: report.opportunityId }
  },
  async labelOf(id) {
    const report = await findMissionReportForAdmin(activityReportIdSchema.parse(id), new Date())
    return report && { label: toMonthValue(report.month) }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const mission = await findMissionForAdmin(filters.missionId, new Date())
    const reports = mission?.activityReports ?? []
    return pageOf(reports, { order, limit, offset }, reportSummaryView, { newestFirst: true })
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { missionId, month, recipientIds: recipients, ...rest } = data
    return writeRecord({
      run: () =>
        createActivityReport(
          missionId,
          { ...rest, month: startMonthToDate(month), sentAt: null, content: null },
          recipients,
        ),
      ctx,
      texts: WRITES.create,
      logContext: { missionId },
      errorMessage: reportErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: async ({ id, fields = {} }, ctx) => {
    const { reportSection, recipientIds: recipients, ...patch } = fields
    // Un CRA envoyé garde sa date et ses destinataires, qui attestent à qui il est parti : effacer `sentAt` le rendrait supprimable, retirer un destinataire lèverait la garde de sa personne. Seul l'admin lève ce refus.
    const alters = patch.sentAt === null || recipients !== undefined
    if (alters && (await findMissionReportForAdmin(id, new Date()))?.sentAt) {
      return toolError(patch.sentAt === null ? UNSEND_REFUSAL : RECIPIENTS_REFUSAL)
    }
    return writeRecord({
      run: async () => {
        if (reportSection === undefined) {
          return updateActivityReport(id, patch, undefined, recipients)
        }
        return withId(await replaceActivityReportSection(id, reportSection), id)
      },
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: reportErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "missions",
      entity: "activity-report",
      id,
      label,
      current: async () => {
        const report = await findMissionReportForAdmin(id, new Date())
        return (
          report && {
            label: toMonthValue(report.month),
            refusal: activityReportRefusal(report),
          }
        )
      },
      run: () => deleteActivityReport(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
      cascade: ({ removedFiles }) => fileCascade(removedFiles),
    }),
})
