import "server-only"
import { z } from "zod"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { zonedToday } from "@/lib/date-time"
import {
  DEFAULT_LEAVE_DAYS,
  DEFAULT_WORKING_DAYS,
  leaveExceedsWorkingDays,
  MAX_DAYS_PER_WEEK,
  MIN_DAYS_PER_WEEK,
} from "@/lib/finances/scenarios"
import { forecastScenarioIdSchema } from "@/lib/ids"
import { isHalfDay } from "@/lib/schemas/fields"
import { DAYS_IN_YEAR, type ForecastScenarioInput } from "@/lib/schemas/forecast"
import {
  createForecastScenario,
  deleteForecastScenario,
  updateForecastScenario,
  type ForecastScenarioError,
} from "@/server/finances/forecast"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, joinHint } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { findAccountingRatesForAdmin } from "@/server/queries/comptabilite"
import {
  findForecastScenarioLabel,
  findForecastScenarios,
  type AdminForecastScenario,
} from "@/server/queries/forecast"

import { dailyRateField, financeNotes } from "../fields"
import { scenarioSummaryView, scenarioView } from "../views"
import { checkedWrite, mergedUpdate, STALE_MESSAGE, type Refused } from "../write"

const entityField = z
  .literal("forecast-scenario")
  .describe('Type of finance record: always "forecast-scenario" here.')

const DAYS_PER_WEEK_MESSAGE = `daysPerWeek goes from ${MIN_DAYS_PER_WEEK} to ${MAX_DAYS_PER_WEEK}, by half days.`

function yearDaysField(minimum: number, name: string) {
  const message = `${name} is a whole number of days from ${minimum} to ${DAYS_IN_YEAR}.`
  return z.number().int(message).min(minimum, message).max(DAYS_IN_YEAR, message)
}

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  name: z
    .string()
    .trim()
    .min(1)
    .describe('Name of the scenario (e.g. "Quatre jours par semaine").'),
  daysPerWeek: z
    .number()
    .min(MIN_DAYS_PER_WEEK, DAYS_PER_WEEK_MESSAGE)
    .max(MAX_DAYS_PER_WEEK, DAYS_PER_WEEK_MESSAGE)
    .refine(isHalfDay, { error: DAYS_PER_WEEK_MESSAGE })
    .describe("Days billed each week, 0.5 to 5 by half days."),
  dailyRate: dailyRateField,
  workingDays: yearDaysField(1, "workingDays").describe("Working days of the year."),
  leaveDays: yearDaysField(0, "leaveDays").describe(
    "Days of leave taken from the working days, not above workingDays.",
  ),
  notes: financeNotes,
} as const

const createDataSchema = z
  .strictObject({
    ...fieldShape,
    workingDays: fieldShape.workingDays.default(DEFAULT_WORKING_DAYS),
    leaveDays: fieldShape.leaveDays.default(DEFAULT_LEAVE_DAYS),
    notes: fieldShape.notes.default(null),
  })
  .describe("Fields of the scenario to create. Required: name, daysPerWeek and dailyRate.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears notes.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z.strictObject({}).describe("No filter.").optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  forecastScenarioIdSchema.describe("Id of the scenario to update. Get it from finances_search."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  forecastScenarioIdSchema.describe("Id of the scenario to delete. Get it from finances_search."),
)

const leaveRefusal = (scenario: ForecastScenarioInput): string | null =>
  leaveExceedsWorkingDays(scenario)
    ? "leaveDays cannot exceed workingDays. Correct one of the two: on an update that sends only one, the stored value counts."
    : null

const storedInput = ({
  name,
  daysPerWeek,
  dailyRate,
  workingDays,
  leaveDays,
  notes,
}: AdminForecastScenario): ForecastScenarioInput => ({
  name,
  daysPerWeek,
  dailyRate,
  workingDays,
  leaveDays,
  notes,
})

function scenarioErrorMessage(error: ForecastScenarioError | Refused): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("finances", "forecast-scenario")
    case "stale":
      return STALE_MESSAGE
    case "refused":
      return error.message
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "finances", key: "forecast_scenario", noun: "scenario" },
  "Call finances_search with its name to check whether it was created before retrying.",
)

const findScenario = async (id: string) =>
  (await findForecastScenarios()).find((scenario) => scenario.id === id) ?? null

export const forecastScenarioEntity = defineEntity({
  entity: "forecast-scenario",
  docs: {
    search: "a forecast scenario by its name",
    fetch:
      "For a forecast scenario (a what-if year of billing): name, daysPerWeek, dailyRate, workingDays, leaveDays, notes, and the amounts of next year (year, days billed, revenue, contributions, tax, net), the last three null while no accounting rate applies.",
    queryRow:
      "for a forecast scenario (no filter) its id, name, daysPerWeek, dailyRate, workingDays, leaveDays and notes, its amounts being read with finances_fetch",
    querySort:
      "Scenarios are listed in the order of their creation: asc (default) from the oldest.",
    create: `For a forecast scenario: name, daysPerWeek and dailyRate are required, workingDays defaults to ${DEFAULT_WORKING_DAYS} and leaveDays to ${DEFAULT_LEAVE_DAYS}.`,
    update: "For a forecast scenario: leaveDays stays at most workingDays.",
    delete: "A forecast scenario is named by its name.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const scenarios = await findForecastScenarios()
    return scenarios
      .filter(({ name }) => matchesSearch(needle, name))
      .map(({ id, name, daysPerWeek, dailyRate }) => ({
        entity: "forecast-scenario" as const,
        id,
        label: name,
        hint: joinHint(`${daysPerWeek} days a week`, `${dailyRate} € a day`),
      }))
  },
  async fetch(id) {
    const [scenario, rates] = await Promise.all([findScenario(id), findAccountingRatesForAdmin()])
    return scenario && scenarioView(scenario, rates, zonedToday(new Date()))
  },
  labelOf: (id) => findForecastScenarioLabel(forecastScenarioIdSchema.parse(id)),
  querySchema,
  async query({ order, limit, offset }) {
    const scenarios = await findForecastScenarios()
    return pageOf(scenarios, { order, limit, offset }, scenarioSummaryView)
  },
  createSchema,
  create: ({ data }, ctx) =>
    writeRecord({
      run: () => checkedWrite(data, leaveRefusal, createForecastScenario),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: scenarioErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: () =>
        mergedUpdate({
          read: () => findScenario(id),
          merge: (current) => ({ ...storedInput(current), ...fields }),
          check: leaveRefusal,
          write: (input, version) => updateForecastScenario(id, input, version),
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: scenarioErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "finances",
      entity: "forecast-scenario",
      id,
      label,
      current: async () => {
        const scenario = await findForecastScenarioLabel(id)
        return scenario && { label: scenario.label, refusal: null }
      },
      run: () => deleteForecastScenario(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
