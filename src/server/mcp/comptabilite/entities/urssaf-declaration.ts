import "server-only"
import { z } from "zod"

import { urssafRows, urssafYear } from "@/lib/comptabilite/declaration-views"
import { parsePeriodId } from "@/lib/comptabilite/period-ids"
import { formatMonthYear, zonedToday } from "@/lib/date-time"
import { clearUrssafDeclaration, saveUrssafDeclaration } from "@/server/comptabilite/declarations"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { findUrssafDeclarationsForAdmin } from "@/server/queries/comptabilite"

import {
  clearPeriod,
  CREATE_DOC,
  matchesPeriod,
  PERIOD_SORT_DOC,
  periodCreation,
  periodFilterShape,
  periodHits,
  periodKeyOf,
  trackingDay,
  trackingShape,
  writePeriod,
} from "../declaration-tools"
import { urssafPeriodView } from "../views"

const entityField = z
  .literal("urssaf-declaration")
  .describe('Type of accounting record: always "urssaf-declaration" here.')

export const periodKey = periodKeyOf("urssaf-declaration", (key) => {
  const period = parsePeriodId(key)
  return period?.kind === "urssaf" ? period.month : null
})

const fieldsSchema = z
  .strictObject({
    ...trackingShape,
    dueOn: trackingDay(
      "Deadline, YYYY-MM-DD. null: back to the last day of the month after the period.",
    ),
  })
  .partial()
  .describe("Fields to record. A field left out stays unchanged, null clears it.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z.strictObject(periodFilterShape).describe("Filters.").optional(),
  ...pageQueryShape,
})

const idField = periodKey.schema.describe("Key of the period, urssaf:YYYY-MM.")

const updateSchema = updateSchemaWithoutDetailsOf(entityField, idField, fieldsSchema)

const deleteSchema = deleteSchemaOf(entityField, idField)

export const PERIOD_NOT_FOUND =
  "No URSSAF period has this key (period_not_found): the periods go from the month of the first payment to the last ended month. List them with comptabilite_query (entity urssaf-declaration)."

const WRITES = writeTexts(
  { prefix: "comptabilite", key: "urssaf_declaration", noun: "URSSAF declaration" },
  "Call comptabilite_fetch with the key of its period to check its record before retrying.",
)

async function listPeriods() {
  const now = new Date()
  const periods = await findUrssafDeclarationsForAdmin(now)
  return urssafRows(periods, zonedToday(now)).map((period) => ({
    ...period,
    label: formatMonthYear(period.month),
  }))
}

export const findPeriod = async (id: string) =>
  (await listPeriods()).find((period) => period.id === id) ?? null

export const urssafDeclarationEntity = defineEntity({
  entity: "urssaf-declaration",
  docs: {
    search: 'a URSSAF period by its month in French (e.g. "février 2027")',
    fetch:
      'For a URSSAF declaration, whose id is the key of its period (urssaf:YYYY-MM): label, month, status (A_DECLARER, DECLAREE or PRELEVEE), overdue, due day, revenue received excluding tax and contributions, both in whole euros as the official form takes them (contributions { kind: "rate_missing" } when no rate is recorded, or when none was as the period was declared, the amount staying frozen: never guess one), applied rate, invoices paid in the month (id, number), record (declaredOn, debitedOn, notes, fileName, or null when the period has none) and drift (null, or what the payments give now when it differs from the declared amount).',
    queryRow:
      "for a URSSAF period (filters status, year) its key as id and the same fields as comptabilite_fetch",
    querySort: PERIOD_SORT_DOC,
    create: CREATE_DOC,
    update:
      "For a URSSAF declaration: id is the key of the period, and the first update creates its record. declaredOn freezes the revenue and the contributions at what the payments give then, debitedOn needs declaredOn. Its receipt is attached with comptabilite_upload, once the period has a record.",
    delete:
      'A URSSAF declaration is named by the label of its period, copied as search or query returns it ("février 2027"). Deleting clears its record (dates, notes, receipt, frozen amounts): a period deduced from the payments stays, back to A_DECLARER with amounts computed again, and an old month without payment, listed only for its record, disappears. A debited (PRELEVEE) record is only cleared by the owner, and a period without a record has nothing to delete.',
  },
  search: async (query) =>
    periodHits("urssaf-declaration", await listPeriods(), query, () => "URSSAF"),
  async fetch(id) {
    const period = await findPeriod(id)
    return period && urssafPeriodView(period)
  },
  async labelOf(id) {
    const period = await findPeriod(id)
    return period && { label: period.label }
  },
  querySchema,
  async query({ filters = {}, order, limit, offset }) {
    const periods = (await listPeriods()).filter(matchesPeriod(filters, urssafYear))
    return pageOf(periods, { order, limit, offset }, urssafPeriodView, { newestFirst: true })
  },
  ...periodCreation(entityField),
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writePeriod({
      id,
      debitedOn: fields.debitedOn,
      find: findPeriod,
      run: () =>
        saveUrssafDeclaration(periodKey.parse(id), fields, null, {
          now: new Date(),
        }),
      ctx,
      texts: WRITES.update,
      periodNotFound: PERIOD_NOT_FOUND,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    clearPeriod({
      entity: "urssaf-declaration",
      id,
      label,
      find: findPeriod,
      run: () => clearUrssafDeclaration(periodKey.parse(id)),
      ctx,
      texts: WRITES.delete,
    }),
})
