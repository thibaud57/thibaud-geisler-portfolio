import "server-only"
import { z } from "zod"

import { ContractStatus } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { assertNever } from "@/lib/assert-never"
import { opportunityIdSchema } from "@/lib/ids"
import { EXIT_ROLE_MAX_LENGTH } from "@/lib/schemas/engagement-journal"
import {
  createEngagementJournal,
  deleteEngagementJournal,
  updateEngagementJournal,
  type EngagementJournalError,
} from "@/server/crm/engagement-journals"
import type { DetailsSectionError } from "@/server/crm/details-section"
import { withDays } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, presentCascade } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaOf } from "@/server/mcp/update-input"
import {
  findEngagementForAdmin,
  findEngagementJournalDeletionFacts,
  findEngagementsForAdmin,
  type EngagementRow,
} from "@/server/queries/engagements"

import { monthField, withMonths } from "../day-fields"
import { engagementJournalRefusal } from "../delete-refusals"
import { details, detailsErrorMessage } from "../fields"

const entityField = z
  .literal("engagement-journal")
  .describe('Type of CRM record: always "engagement-journal" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  exitRole: z
    .string()
    .trim()
    .min(1, "Pass null to clear the exit role.")
    .max(EXIT_ROLE_MAX_LENGTH)
    .nullable()
    .describe(
      `Role held when leaving, at most ${EXIT_ROLE_MAX_LENGTH} characters. null clears it.`,
    ),
  endMonth: monthField(
    "2025-10",
    "End month, YYYY-MM (e.g. 2025-10), not before the start month of the opportunity. Refused on a freelance contract, whose end comes from the phases of the mission. null clears it.",
  ),
  details,
} as const

const createDataSchema = z
  .strictObject({
    opportunityId: opportunityIdSchema.describe(
      "Id of the accepted opportunity (status ACCEPTEE, any contract) that has no journal yet. Get it from crm_search with the entity opportunity.",
    ),
    exitRole: fieldShape.exitRole.optional(),
    endMonth: fieldShape.endMonth.optional(),
    details: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Whole Details text (the personal Bilan) in markdown. Omit it to get the standard section template (Rôle et équipe, Ressenti, ...).",
      ),
  })
  .describe("Fields of the journal to create. Only opportunityId is required.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears a field.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      contract: z.enum(ContractStatus).optional().describe("Only this contract."),
    })
    .describe("Filters, combined with AND.")
    .optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaOf(
  entityField,
  opportunityIdSchema.describe(
    "Id of the journal, which is the id of its opportunity. Get it from crm_fetch or crm_query.",
  ),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  opportunityIdSchema.describe(
    "Id of the journal, which is the id of its opportunity. Get it from crm_query.",
  ),
)

type EngagementWriteError =
  EngagementJournalError | { code: "journal_exists" } | DetailsSectionError

// `onNotFound` : l'opportunité ou le journal absent n'appelle pas la même correction.
export function engagementErrorMessage(error: EngagementWriteError, onNotFound: string): string {
  switch (error.code) {
    case "not_found":
      return onNotFound
    case "not_engagement":
      return "This opportunity is not accepted (status ACCEPTEE), so it has no engagement journal and no notes. If it was accepted, fix its status with crm_update (entity opportunity), then call the tool again."
    case "end_on_freelance":
      return "endMonth cannot be set on a freelance contract: the end of a freelance engagement comes from the phases of its mission. Send the call again without endMonth."
    case "end_before_start":
      return "endMonth cannot be before the start month of the opportunity. Send a month on or after it, or crm_update the startMonth of the opportunity first."
    case "stale":
      return "The journal changed in the meantime. Call crm_fetch (entity engagement-journal) to read it, then call the tool again."
    case "journal_exists":
      return "This engagement already has a journal. Change it with crm_update (entity engagement-journal) instead."
    case "no_details":
    case "section_not_found":
      return detailsErrorMessage(error, "journal")
    default:
      return assertNever(error)
  }
}

const OPPORTUNITY_NOT_FOUND =
  "No opportunity has this id. Call crm_search with the entity opportunity to find the right id, then call the tool again."

const JOURNAL_NOT_FOUND =
  "No journal has this id (the id of its accepted opportunity). If the opportunity exists and has no journal yet, create it with crm_create (entity engagement-journal), otherwise call crm_search with the entity opportunity to find the right id, then call the tool again."

// Le journal sans son bilan complet, pour la liste comme pour la fiche.
const factsOf = (row: EngagementRow) => ({
  id: row.id,
  title: row.title,
  company: row.company?.name ?? null,
  via: row.via,
  contract: row.contract,
  role: row.role,
  exitRole: row.journalFields.exitRole,
  period: withDays(row.period, ["start", "end"]),
  ongoing: row.ongoing,
  state: row.journal,
})

const WRITES = writeTexts(
  { prefix: "crm", key: "engagement_journal", noun: "engagement journal" },
  "Call crm_fetch with the entity engagement-journal and the opportunityId as id to check whether it was created before retrying.",
)

export const engagementJournalEntity = defineEntity({
  entity: "engagement-journal",
  docs: {
    fetch:
      "For an engagement journal (its id is the id of its accepted opportunity): the facts of the opportunity (title, company, via, contract, role, start month, period, whether it is ongoing), exitRole, endMonth, the Details (the personal Bilan) and the ids of its notes (their text with crm_query, entity engagement-note). An engagement without a journal is not found: create it with crm_create.",
    queryRow:
      "for an engagement journal id, title, company, contract, role, exit role, period, whether it is ongoing and state (written or to_write)",
    querySort:
      "The engagement journals are listed in the order of the history, latest start first and engagements without a start last: order desc reverses it. filters.contract keeps one contract.",
    create:
      "For an engagement journal, only opportunityId is required (an accepted opportunity without a journal): exitRole and endMonth (YYYY-MM, refused on a freelance contract) are optional, and the Details get the standard section template unless you send your own. Creating an engagement note on an engagement without a journal creates it too.",
    update:
      "For an engagement journal: fields (exitRole, endMonth, details), or detailsSection to fill one section of the Bilan (a Bilan emptied before starts again from the template). An engagement without a journal is created with crm_create.",
    delete:
      "An engagement journal is named by the title of its opportunity and refused when it holds an exit role, an end month, a written Bilan or notes: only the owner deletes it, from the admin. An empty journal (no exit role, end month, written Bilan or notes) can be deleted, and any note added concurrently goes with it; the opportunity stays.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const engagement = await findEngagementForAdmin(opportunityIdSchema.parse(id), new Date())
    if (engagement?.journal == null) return null

    const { journalFields, startMonth, notes } = engagement
    return {
      ...factsOf(engagement),
      ...withMonths({ startMonth, endMonth: journalFields.endMonth }, ["startMonth", "endMonth"]),
      details: journalFields.details,
      noteIds: notes.map((note) => note.id),
    }
  },
  async labelOf(id) {
    const facts = await findEngagementJournalDeletionFacts(opportunityIdSchema.parse(id))
    return facts && { label: facts.label }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const engagements = await findEngagementsForAdmin(new Date())
    const journals = engagements.filter(
      (engagement) =>
        engagement.journal !== null &&
        (filters?.contract === undefined || engagement.contract === filters.contract),
    )
    return pageOf(journals, { order, limit, offset }, factsOf)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { opportunityId, ...fields } = data
    return writeRecord({
      run: () => createEngagementJournal(opportunityId, fields),
      ctx,
      texts: WRITES.create,
      logContext: { opportunityId },
      errorMessage: (error) => engagementErrorMessage(error, OPPORTUNITY_NOT_FOUND),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {}, detailsSection }, ctx) => {
    return writeRecord({
      run: () => updateEngagementJournal(id, fields, detailsSection),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: (error) => engagementErrorMessage(error, JOURNAL_NOT_FOUND),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "crm",
      entity: "engagement-journal",
      id,
      label,
      current: async () => {
        const facts = await findEngagementJournalDeletionFacts(id)
        return facts && { label: facts.label, refusal: engagementJournalRefusal(facts) }
      },
      run: () => deleteEngagementJournal(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
      cascade: ({ noteIds }) => presentCascade([{ entity: "engagement-note", ids: noteIds }]),
    }),
})
