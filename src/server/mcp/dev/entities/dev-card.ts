import "server-only"
import { z } from "zod"

import { DevCardPriority, DevCardStatus, DevCardType } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { devCardRef, parseDevCardRef } from "@/lib/dev/dev-cards"
import { SUBPROJECT_REF_PATTERN } from "@/lib/dev/subproject-ref"
import { devCardIdSchema, devProjectIdSchema } from "@/lib/ids"
import {
  DEV_CARD_TITLE_MAX_LENGTH,
  SENTRY_ISSUE_MAX_LENGTH,
  SENTRY_ISSUE_PATTERN,
} from "@/lib/schemas/dev-card"
import { toSingleLine } from "@/lib/schemas/fields"
import {
  createDevCard,
  deleteUnstartedDevCard,
  updateDevCard,
  type DevCardDeleteError,
  type DevCardWriteError,
} from "@/server/dev/dev-cards"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, joinHint } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  countDevCardRuns,
  findDevCard,
  findDevCards,
  findDevCardTitle,
  type DevCardRow,
} from "@/server/queries/dev-cards"

import { optionalText } from "../../crm/fields"
import {
  CARD_WITH_PULL_REQUEST_REFUSAL,
  CARD_WITH_RUN_REFUSAL,
  devCardRefusal,
  startedCardRefusal,
} from "../delete-refusals"

const entityField = z
  .literal("dev-card")
  .describe('Type of development tracking record: always "dev-card" here.')

const projectIdField = devProjectIdSchema.describe(
  "Id of the development project of the card. Get it from dev_search (entity dev-project).",
)

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  projectId: projectIdField,
  title: z
    .string()
    .overwrite(toSingleLine)
    .min(1)
    .max(DEV_CARD_TITLE_MAX_LENGTH)
    .describe(
      `What has to be done, on one line of at most ${DEV_CARD_TITLE_MAX_LENGTH} characters.`,
    ),
  type: z.enum(DevCardType).describe("FEATURE, BUG, AUDIT, DETTE (technical debt) or DOCS."),
  priority: z.enum(DevCardPriority).describe("HAUTE (high), MOYENNE (medium) or BASSE (low)."),
  status: z
    .enum(DevCardStatus)
    .describe("Column of the board: BACKLOG, PRET (ready), EN_COURS, EN_REVUE or FAIT (done)."),
  subproject: z
    .string()
    .trim()
    .regex(SUBPROJECT_REF_PATTERN, "Expected <feature>/<NN>-<slug>, e.g. alertes/01-schema.")
    .nullable()
    .describe(
      'Sub-project of docs/superpowers/ this card moves forward, as "<feature>/<NN>-<slug>" (e.g. "alertes/01-schema"), carried by one card of the project only. null clears it.',
    ),
  sentryIssue: z
    .string()
    .trim()
    .max(SENTRY_ISSUE_MAX_LENGTH)
    .regex(SENTRY_ISSUE_PATTERN, "Expected the short id of the issue, e.g. ACME-WEB-16.")
    .nullable()
    .describe('Short id of the Sentry issue this card fixes (e.g. "ACME-WEB-16"). null clears it.'),
  notes: optionalText("Free notes in markdown."),
} as const

const createDataSchema = z
  .strictObject({
    ...fieldShape,
    status: fieldShape.status.default("BACKLOG"),
    subproject: fieldShape.subproject.default(null),
    sentryIssue: fieldShape.sentryIssue.default(null),
    notes: fieldShape.notes.default(null),
  })
  .describe("Fields of the card to create. Required: projectId, title, type and priority.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears an optional field.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      projectId: projectIdField.optional(),
      status: z.enum(DevCardStatus).optional().describe("Only this column of the board."),
      type: z.enum(DevCardType).optional().describe("Only this type."),
      open: z.boolean().optional().describe("true: every card that is not FAIT."),
    })
    .optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  devCardIdSchema.describe("Id of the card to update. Get it from dev_search first."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  devCardIdSchema.describe("Id of the card to delete. Get it from dev_search first."),
)

const rowView = (row: DevCardRow) => ({
  id: row.id,
  card: devCardRef(row.number),
  title: row.title,
  type: row.type,
  priority: row.priority,
  status: row.status,
  subproject: row.subproject,
  sentryIssue: row.sentryIssue,
  project: { id: row.project.id, name: row.project.name },
})

function devCardWriteErrorMessage(error: DevCardWriteError): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("dev", "card")
    case "stale":
      return "The card changed while you were writing it. Call dev_fetch to read its current values, then call the tool again."
    case "project_not_found":
      return "projectId matches no development project. Call dev_search with the entity dev-project to find its id, then call the tool again."
    case "subproject_taken": {
      const holder = devCardRef(error.number)
      return `The card ${holder} of this project already carries this sub-project. Update that card instead (dev_search "${holder}"), or send another subproject.`
    }
    case "run_not_settled":
      return "The last run of this card is neither done nor abandoned, so its projectId, subproject and sentryIssue cannot change. Send the other fields alone, or ask the owner to finish or abandon the run from the admin."
    case "open_pull_request":
      return "The pull request of this card is open, so its projectId, subproject and sentryIssue cannot change until it is merged or closed. Send the other fields alone."
    default:
      return assertNever(error)
  }
}

function devCardDeleteErrorMessage(
  error: Exclude<DevCardDeleteError, { code: "not_found" }>,
): string {
  switch (error.code) {
    case "started":
      return startedCardRefusal(error.status)
    case "has_run":
      return CARD_WITH_RUN_REFUSAL
    case "has_pull_request":
      return CARD_WITH_PULL_REQUEST_REFUSAL
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "dev", key: "dev_card", noun: "card" },
  "Call dev_query with its projectId to check whether it was created before retrying.",
)

export const devCardEntity = defineEntity({
  entity: "dev-card",
  docs: {
    search:
      'For a dev-card (a card of the Kanban, found by title or number, "C-22" or "22"), hint is "C-<number> · project · status".',
    fetch:
      "For a dev-card: its number (card), title, type, priority, status, origin, sub-project, Sentry issue, notes, project, run (the last run the owner launched on it and did not abandon, as last read by the admin: runId, type, status, failureReason, quotaResetsAt, or null) and pullRequest (the last GitHub pull request that carries its work: number, url, state OPEN, MERGED or CLOSED, or null).",
    queryRow:
      "for a dev-card id, card, title, type, priority, status, subproject, sentryIssue and project (filters projectId, status, type and open)",
    querySort:
      "Cards are listed by priority (HAUTE, MOYENNE, BASSE) then latest change: sort is ignored, order desc reverses the list.",
    create:
      "A dev-card is one thing to do on a development project. Before creating one, call dev_search for the project, then dev_query with its projectId and open, to avoid a duplicate. It starts in BACKLOG unless status is sent.",
    update: "A dev-card has no Details: send fields, status included to move it on the board.",
    delete:
      "A dev-card is named by its exact title, and deleted only while BACKLOG or PRET, without any run or pull request: otherwise only the owner deletes it, from the admin.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const number = parseDevCardRef(query)
    const rows = await findDevCards()
    return rows
      .filter((row) => row.number === number || matchesSearch(needle, row.title))
      .map((row) => ({
        entity: "dev-card" as const,
        id: row.id,
        label: row.title,
        hint: joinHint(devCardRef(row.number), row.project.name, row.status),
        exact: [devCardRef(row.number), String(row.number)],
      }))
  },
  async fetch(id) {
    const card = await findDevCard(devCardIdSchema.parse(id))
    if (card === null) return null
    const { origin, notes, run, pullRequest } = card
    return { ...rowView(card), origin, notes, run, pullRequest }
  },
  async labelOf(id) {
    const title = await findDevCardTitle(devCardIdSchema.parse(id))
    return title === null ? null : { label: title }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    return pageOf(await findDevCards(filters), { order, limit, offset }, rowView)
  },
  createSchema,
  create: ({ data }, ctx) =>
    writeRecord({
      run: () => createDevCard(data, "CLAUDE_CODE"),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: devCardWriteErrorMessage,
      invalidate: revalidateAdminPages,
      logged: ({ id }) => ({ id }),
      rendered: ({ id, number }) => ({ id, card: devCardRef(number) }),
    }),
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: () => updateDevCard(id, fields),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: devCardWriteErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "dev",
      entity: "dev-card",
      id,
      label,
      current: async () => {
        const card = await findDevCard(id)
        if (card === null) return null
        const refusal = devCardRefusal({
          status: card.status,
          hasRun: (await countDevCardRuns(card.id)) > 0,
          hasPullRequest: card.pullRequest !== null,
        })
        return { label: card.title, refusal }
      },
      run: () => deleteUnstartedDevCard(id),
      errorMessage: devCardDeleteErrorMessage,
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
