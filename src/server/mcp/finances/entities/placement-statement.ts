import "server-only"
import { z } from "zod"

import type { Prisma } from "@/generated/prisma/client"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { assertNever } from "@/lib/assert-never"
import { placementIdSchema, placementStatementIdSchema } from "@/lib/ids"
import type { StatementInput } from "@/lib/schemas/placement"
import { deleteStatement, saveStatement, type StatementError } from "@/server/finances/placements"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { findStatementRecord } from "@/server/queries/finance-records"
import { findAdminPlacements } from "@/server/queries/finances"

import { statementDeleteRefusal } from "../delete-refusals"
import { pastDayField, signedEurosField, unsignedEurosField } from "../fields"
import { statementLabel, statementViews } from "../views"
import { mergedUpdate, STALE_MESSAGE, type Refused } from "../write"

const entityField = z
  .literal("placement-statement")
  .describe('Type of finance record: always "placement-statement" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  on: pastDayField("Day of the statement, YYYY-MM-DD, not after today."),
  value: unsignedEurosField("Value of the placement that day, in euros (19400), not cents."),
  paidIn: signedEurosField(
    "Net amount paid in since the previous statement, in euros (6000), negative for a net withdrawal, not cents. Leave it out when it is not known: never estimate it. Refused on the first statement of a placement.",
  ),
} as const

const createDataSchema = z
  .strictObject({
    placementId: placementIdSchema.describe("Id of the placement. Get it from finances_search."),
    ...fieldShape,
    paidIn: fieldShape.paidIn.optional(),
  })
  .describe("Fields of the statement to create. Required: placementId, on and value.")

const updateFieldsSchema = z
  .strictObject({ ...fieldShape, paidIn: fieldShape.paidIn.nullable() })
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears paidIn.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      placementId: placementIdSchema.describe("The placement whose statements to list. Required."),
      year: z.number().int().optional().describe("Only the statements of this year (2026)."),
    })
    .describe("Filters. placementId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  placementStatementIdSchema.describe("Id of the statement to update. Get it from finances_query."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  placementStatementIdSchema.describe("Id of the statement to delete. Get it from finances_query."),
)

// Les valeurs d'un relevé telles que le domaine les reprend : il s'écrit toujours entier.
export const storedInput = ({
  parentId,
  on,
  valueCents,
  paidInCents,
}: NonNullable<Awaited<ReturnType<typeof findStatementRecord>>>): StatementInput => ({
  placementId: parentId,
  on,
  valueCents,
  paidInCents,
})

function statementErrorMessage(error: StatementError | Refused): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("finances", "placement or statement")
    case "stale":
      return STALE_MESSAGE
    case "statement_in_future":
      return "on cannot be a future day (statement_in_future)."
    case "statement_date_taken":
      return "Another statement of this placement is already dated that day (statement_date_taken). Update that one instead, or send another day."
    case "paid_in_on_first":
      return "The first statement of a placement takes no paidIn (paid_in_on_first): leave it out, the gain is computed from the next statement on."
    // La création et la modification n'envoient aucun fichier : ces codes ne sortent pas d'ici.
    case "file_type_not_allowed":
    case "file_empty":
    case "file_too_large":
    case "file_type_mismatch":
      return `The file was refused (${error.code}).`
    case "refused":
      return error.message
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "finances", key: "placement_statement", noun: "statement" },
  "Call finances_fetch on the placement to check whether the statement was created before retrying.",
)

// Le domaine rend aussi les clés du rapport, qui ne sortent pas.
const writtenStatement = { ...byId, rendered: byId.logged }

const viewsOf = async (where: Prisma.PlacementWhereInput) =>
  (await findAdminPlacements(where)).flatMap(statementViews)

export const placementStatementEntity = defineEntity({
  entity: "placement-statement",
  docs: {
    fetch:
      "For a placement statement: label, placementId, on (its day), value, paidIn, gain since the previous statement (null when unknown) and hasReport.",
    queryRow:
      "for a placement statement (filters placementId, required, and year) the same fields as finances_fetch",
    querySort: "The statements of a placement are sorted by day: asc (default) from the oldest.",
    create:
      "For a placement statement: placementId, on and value are required. Send paidIn only when it is known, without it the gain stays unknown. A placement has one statement per day. Its report is attached afterwards with finances_upload.",
    update:
      "For a placement statement: fields on, value and paidIn. null clears paidIn, its report is kept: it is replaced with finances_upload.",
    delete:
      "A placement statement: label is the `label` of the row returned by finances_query. The last one of a placement is refused, and one that carries a report is refused to an agent.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const views = await viewsOf({ statements: { some: { id } } })
    return views.find((view) => view.id === id) ?? null
  },
  async labelOf(id) {
    const statement = await findStatementRecord(placementStatementIdSchema.parse(id))
    return statement && { label: statementLabel(statement) }
  },
  querySchema,
  async query({ filters: { placementId, year }, order, limit, offset }) {
    const statements = (await viewsOf({ id: placementId })).filter(
      ({ on }) => year === undefined || on.startsWith(`${year}-`),
    )
    return pageOf(statements, { order, limit, offset }, (view) => view, { newestFirst: true })
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { placementId, on, value, paidIn = null } = data
    return writeRecord({
      run: () =>
        saveStatement(null, { placementId, on, valueCents: value, paidInCents: paidIn }, null),
      ctx,
      texts: WRITES.create,
      logContext: { placementId },
      errorMessage: statementErrorMessage,
      invalidate: revalidateAdminPages,
      ...writtenStatement,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: () =>
        mergedUpdate({
          read: () => findStatementRecord(id),
          merge: (current) => {
            const stored = storedInput(current)
            return {
              ...stored,
              on: fields.on ?? stored.on,
              valueCents: fields.value ?? stored.valueCents,
              // `??` confondrait l'effacement demandé avec un champ non envoyé.
              paidInCents: fields.paidIn === undefined ? stored.paidInCents : fields.paidIn,
            }
          },
          write: (input, version) => saveStatement(id, input, null, version),
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: statementErrorMessage,
      invalidate: revalidateAdminPages,
      ...writtenStatement,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "finances",
      entity: "placement-statement",
      id,
      label,
      current: async () => {
        const statement = await findStatementRecord(id)
        return (
          statement && {
            ...statement,
            label: statementLabel(statement),
            refusal: statementDeleteRefusal(statement),
          }
        )
      },
      run: ({ parentId, version }) => deleteStatement(parentId, id, version),
      ctx,
      texts: WRITES.delete,
      errorMessage: ({ code }) => {
        switch (code) {
          case "stale":
            return STALE_MESSAGE
          case "last_statement":
            return `A placement keeps at least one statement (${code}): add the new one before deleting this one, or delete the placement.`
          default:
            return assertNever(code)
        }
      },
      invalidate: revalidateAdminPages,
    }),
})
