import "server-only"
import { z } from "zod"

import { assertNever } from "@/lib/assert-never"
import { accountingRateIdSchema } from "@/lib/ids"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import {
  createAccountingRate,
  hasPublisherRate,
  updateAccountingRate,
  type AccountingRateError,
} from "@/server/comptabilite/accounting-rates"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { findAccountingRatesForAdmin } from "@/server/queries/comptabilite"

import { percentField } from "../fields"
import { accountingRateView } from "../views"

const entityField = z
  .literal("accounting-rate")
  .describe('Type of accounting record: always "accounting-rate" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  validFrom: dateColumnDay({
    example: "2027-01-01",
    description: "Day from which the rate applies, YYYY-MM-DD. One rate per day.",
  }),
  contributionRate: percentField.describe(
    "Social contribution rate (URSSAF) in percent of the turnover received (25.8 for 25.8 %).",
  ),
  withAcre: z
    .boolean()
    .describe("true: contributionRate is the reduced rate of the ACRE exemption."),
  taxProvisionRate: percentField.describe(
    "Share of the total excluding tax set aside for income tax, in percent (10 for 10 %).",
  ),
} as const

const querySchema = z.strictObject({
  entity: entityField,
  filters: z.strictObject({}).describe("A rate has no filter.").optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({
  entity: entityField,
  data: z.strictObject(fieldShape).describe("Fields of the rate to create, all required."),
})

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  accountingRateIdSchema.describe(
    "Id of the rate to update. Get it from comptabilite_query (entity accounting-rate).",
  ),
  z
    .strictObject(fieldShape)
    .partial()
    .describe("Fields to change. A field left out stays unchanged."),
)

function rateErrorMessage(error: AccountingRateError): string {
  switch (error.code) {
    case "not_found":
      return "No accounting rate has this id (not_found). List the rates with comptabilite_query (entity accounting-rate), then call the tool again."
    case "publisher_not_found":
      return "The app has no publisher record, so a rate cannot be attached (publisher_not_found). Stop and tell the owner."
    case "rate_date_taken":
      return "A rate already applies from this day (rate_date_taken). List the rates with comptabilite_query (entity accounting-rate), then change that one with comptabilite_update."
    case "stale":
      return "The rate changed in the meantime. Call comptabilite_fetch to read it, then call the tool again."
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "comptabilite", key: "accounting_rate", noun: "accounting rate" },
  "Call comptabilite_query with the entity accounting-rate to check whether it was created before retrying.",
)

export const accountingRateEntity = defineEntity({
  entity: "accounting-rate",
  docs: {
    fetch:
      "For an accounting rate: the day it applies from, the contribution rate, whether it is the ACRE rate and the tax provision rate.",
    queryRow:
      "for an accounting rate (no filter) its id, first day, contribution rate, ACRE flag and tax provision rate",
    querySort: "Rates are sorted by the day they apply from: asc (default) from the oldest.",
    create:
      "For an accounting rate: validFrom, contributionRate, withAcre and taxProvisionRate are required. A rate applies until the next one: add a new record when it changes, never rewrite the past one. A rate is never deleted.",
    update: "For an accounting rate: correct a rate that was typed wrong.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const rate = (await findAccountingRatesForAdmin()).find((known) => known.id === id)
    return rate ? accountingRateView(rate) : null
  },
  // Un taux n'a pas de nom
  async labelOf(id) {
    return (await hasPublisherRate(accountingRateIdSchema.parse(id))) ? { label: null } : null
  },
  querySchema,
  async query({ order, limit, offset }) {
    const rates = await findAccountingRatesForAdmin()
    return pageOf(rates, { order, limit, offset }, accountingRateView)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { contributionRate, taxProvisionRate, ...input } = data
    return writeRecord({
      run: () =>
        createAccountingRate({
          ...input,
          contributionRateBp: contributionRate,
          taxProvisionRateBp: taxProvisionRate,
        }),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: rateErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { contributionRate, taxProvisionRate, ...patch } = fields
    return writeRecord({
      run: () =>
        updateAccountingRate(id, {
          ...patch,
          contributionRateBp: contributionRate,
          taxProvisionRateBp: taxProvisionRate,
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: rateErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
})
