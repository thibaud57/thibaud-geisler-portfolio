import "server-only"
import { z } from "zod"

import { ExpenseCategory, ExpenseFrequency, ExpenseUsage } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { endsBeforeStart, zonedToday } from "@/lib/date-time"
import { isActiveExpense } from "@/lib/finances/expenses"
import { companyIdSchema, expenseIdSchema } from "@/lib/ids"
import type { ExpenseInput } from "@/lib/schemas/expense"
import {
  createExpense,
  deleteExpense,
  updateExpense,
  type ExpenseWriteError,
} from "@/server/finances/expenses"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, joinHint } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { findAdminExpenses, findExpenseLabel, type AdminExpense } from "@/server/queries/finances"

import { eurosField, financeNotes } from "../fields"
import { expenseSummaryView, expenseView } from "../views"
import {
  checkedWrite,
  COMPANY_NOT_FOUND_MESSAGE,
  mergedUpdate,
  STALE_MESSAGE,
  type Refused,
} from "../write"

const entityField = z.literal("expense").describe('Type of finance record: always "expense" here.')

const day = (description: string) => dateColumnDay({ example: "2027-01-05", description })

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  name: z.string().trim().min(1).describe('Name of the budget line (e.g. "Assurance habitation").'),
  companyId: companyIdSchema
    .nullable()
    .describe("Id of the company paid, from crm_search (entity company). null: none."),
  usage: z.enum(ExpenseUsage).describe("PERSO (personal) or PRO (business)."),
  category: z.enum(ExpenseCategory).describe("Category of the budget line."),
  frequency: z
    .enum(ExpenseFrequency)
    .describe(
      "HEBDOMADAIRE (weekly), MENSUEL (monthly), TRIMESTRIEL (quarterly), SEMESTRIEL (half-yearly) or ANNUEL (yearly).",
    ),
  amount: eurosField("Amount of one charge, in euros (240 or 12.99), not cents."),
  firstChargeOn: day(
    "Day of the first charge, YYYY-MM-DD: the next ones follow the frequency. null: unknown.",
  ).nullable(),
  endsOn: day(
    "Last day of the expense, YYYY-MM-DD, not before firstChargeOn. null: still running.",
  ).nullable(),
  notes: financeNotes,
} as const

const createDataSchema = z
  .strictObject({
    ...fieldShape,
    companyId: fieldShape.companyId.default(null),
    // `prefault` : un `default` posé sur un codec disparaît du schéma que voit l'agent.
    firstChargeOn: fieldShape.firstChargeOn.prefault(null),
    endsOn: fieldShape.endsOn.prefault(null),
    notes: fieldShape.notes.default(null),
  })
  .describe(
    "Fields of the expense to create. Required: name, usage, category, frequency and amount.",
  )

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe(
    "Fields to change. A field left out stays unchanged, null clears companyId, firstChargeOn, endsOn and notes.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      usage: z.enum(ExpenseUsage).optional().describe("Only this usage."),
      category: z.enum(ExpenseCategory).optional().describe("Only this category."),
      active: z
        .boolean()
        .optional()
        .describe("true: only the expenses still running. false: only the ended ones."),
    })
    .describe("Filters.")
    .optional(),
  ...pageQueryShape,
})

type ExpenseFilters = NonNullable<z.output<typeof querySchema>["filters"]>

const matchesFilters =
  ({ usage, category, active }: ExpenseFilters, today: Date) =>
  (expense: AdminExpense): boolean =>
    (usage === undefined || expense.usage === usage) &&
    (category === undefined || expense.category === category) &&
    (active === undefined || isActiveExpense(expense, today) === active)

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  expenseIdSchema.describe("Id of the expense to update. Get it from finances_search."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  expenseIdSchema.describe("Id of the expense to delete. Get it from finances_search."),
)

const periodRefusal = ({ firstChargeOn, endsOn }: ExpenseInput): string | null =>
  endsBeforeStart(firstChargeOn, endsOn)
    ? "endsOn cannot be before firstChargeOn. Correct one of the two: on an update that sends only one, the stored value counts."
    : null

const storedInput = ({
  name,
  company,
  usage,
  category,
  frequency,
  amountCents,
  firstChargeOn,
  endsOn,
  notes,
}: AdminExpense): ExpenseInput => ({
  name,
  companyId: company && companyIdSchema.parse(company.id),
  usage,
  category,
  frequency,
  amountCents,
  firstChargeOn,
  endsOn,
  notes,
})

function expenseErrorMessage(error: ExpenseWriteError | Refused): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("finances", "expense")
    case "stale":
      return STALE_MESSAGE
    case "company_not_found":
      return COMPANY_NOT_FOUND_MESSAGE
    case "usage_has_purchases":
      return "Purchases are linked to this expense, so it stays professional (usage_has_purchases). Keep usage PRO, or ask the owner to unlink them in the app."
    case "refused":
      return error.message
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "finances", key: "expense", noun: "expense" },
  "Call finances_search with its name to check whether it was created before retrying.",
)

const findExpense = async (id: string) =>
  (await findAdminExpenses()).find((expense) => expense.id === id) ?? null

export const expenseEntity = defineEntity({
  entity: "expense",
  docs: {
    search: "an expense of the budget by its name or its company",
    fetch:
      "For an expense (a recurring charge of the budget): name, company, usage, category, frequency, amount, monthlyCost and yearlyCost (null once ended), first charge, end, next charge and notes.",
    queryRow:
      "for an expense (filters usage, category, active) its id and the same fields as finances_fetch, without notes",
    querySort: "Expenses are sorted by name: asc (default) or desc.",
    create:
      "For an expense: name, usage, category, frequency and amount (one charge) are required. A loan payment and a placement payment are never expenses: they are recorded on their own record.",
    update:
      "For an expense: the same rules as at creation apply, checked against its stored values. An expense with linked purchases stays PRO.",
    delete: "An expense is named by its name. Its linked purchases are kept, without budget line.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const expenses = await findAdminExpenses()
    return expenses
      .filter(({ name, company }) => matchesSearch(needle, name, company?.name))
      .map(({ id, name, company, usage, category }) => ({
        entity: "expense" as const,
        id,
        label: name,
        hint: joinHint(company?.name, usage, category),
      }))
  },
  async fetch(id) {
    const expense = await findExpense(id)
    return expense && expenseView(expense, zonedToday(new Date()))
  },
  labelOf: (id) => findExpenseLabel(expenseIdSchema.parse(id)),
  querySchema,
  async query({ filters = {}, order, limit, offset }) {
    const today = zonedToday(new Date())
    const expenses = (await findAdminExpenses()).filter(matchesFilters(filters, today))
    return pageOf(expenses, { order, limit, offset }, (expense) =>
      expenseSummaryView(expense, today),
    )
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { amount, ...input } = data
    return writeRecord({
      run: () => checkedWrite({ ...input, amountCents: amount }, periodRefusal, createExpense),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: expenseErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { amount, ...patch } = fields
    return writeRecord({
      run: () =>
        mergedUpdate({
          read: () => findExpense(id),
          merge: (current) => ({
            ...storedInput(current),
            ...patch,
            amountCents: amount ?? current.amountCents,
          }),
          check: periodRefusal,
          write: (input, version) => updateExpense(id, input, version),
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: expenseErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "finances",
      entity: "expense",
      id,
      label,
      current: async () => {
        const expense = await findExpenseLabel(id)
        return expense && { label: expense.label, refusal: null }
      },
      run: () => deleteExpense(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
