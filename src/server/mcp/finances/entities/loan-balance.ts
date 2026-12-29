import "server-only"
import { z } from "zod"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { assertNever } from "@/lib/assert-never"
import { loanBalanceIdSchema, loanIdSchema } from "@/lib/ids"
import { deleteLoanBalance, saveLoanBalance, type LoanBalanceError } from "@/server/finances/loans"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { findLoanBalanceRecord } from "@/server/queries/finance-records"
import { findAdminLoan } from "@/server/queries/finances"

import { pastDayField, unsignedEurosField } from "../fields"
import { childrenOf, loanBalanceLabel, loanBalanceView } from "../views"
import { mergedUpdate, STALE_MESSAGE, type Refused } from "../write"

const entityField = z
  .literal("loan-balance")
  .describe('Type of finance record: always "loan-balance" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  on: pastDayField("Day of the balance, YYYY-MM-DD, from the start of the loan to today."),
  balance: unsignedEurosField("Outstanding balance in euros (187500.5), not cents. 0: repaid."),
} as const

const createDataSchema = z
  .strictObject({
    loanId: loanIdSchema.describe("Id of the loan. Get it from finances_search."),
    ...fieldShape,
  })
  .describe("Fields of the balance to create. Required: loanId, on and balance.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({ loanId: loanIdSchema.describe("The loan whose balances to list. Required.") })
    .describe("Filters. loanId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  loanBalanceIdSchema.describe("Id of the balance to update. Get it from finances_query."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  loanBalanceIdSchema.describe("Id of the balance to delete. Get it from finances_query."),
)

function balanceErrorMessage(error: LoanBalanceError | Refused): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("finances", "loan or balance")
    case "stale":
      return STALE_MESSAGE
    case "balance_out_of_range":
      return "on must be from the start of the loan (startedOn in finances_fetch) to today (balance_out_of_range)."
    case "balance_date_taken":
      return "Another balance of this loan is already dated that day (balance_date_taken). Update that one instead, or delete one of the two."
    case "refused":
      return error.message
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "finances", key: "loan_balance", noun: "balance" },
  "Call finances_fetch on the loan to check whether the balance was created before retrying.",
)

export const loanBalanceEntity = defineEntity({
  entity: "loan-balance",
  docs: {
    fetch: "For an outstanding balance of a loan: label, loanId, on (its day) and balance.",
    queryRow:
      "for an outstanding balance (filter loanId, required) the same fields as finances_fetch",
    querySort: "The balances of a loan are sorted by day: asc (default) from the oldest.",
    create:
      "For an outstanding balance: loanId, on and balance are required. On a day that already has one, it corrects it.",
    update: "For an outstanding balance: fields on and balance.",
    delete:
      "An outstanding balance: label is the `label` of the row returned by finances_query. The last one of a loan is refused.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const balance = await findLoanBalanceRecord(loanBalanceIdSchema.parse(id))
    return balance && loanBalanceView(balance)
  },
  async labelOf(id) {
    const balance = await findLoanBalanceRecord(loanBalanceIdSchema.parse(id))
    return balance && { label: loanBalanceLabel(balance) }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const loan = await findAdminLoan(filters.loanId)
    const balances = loan ? childrenOf(loan, loan.balances) : []
    return pageOf(balances, { order, limit, offset }, loanBalanceView, { newestFirst: true })
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { loanId, on, balance } = data
    return writeRecord({
      run: () => saveLoanBalance(loanId, null, { on, balanceCents: balance }),
      ctx,
      texts: WRITES.create,
      logContext: { loanId },
      errorMessage: balanceErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) =>
    writeRecord({
      run: () =>
        mergedUpdate({
          read: () => findLoanBalanceRecord(id),
          merge: (current) => ({
            loanId: current.parentId,
            line: {
              on: fields.on ?? current.on,
              balanceCents: fields.balance ?? current.balanceCents,
            },
          }),
          write: ({ loanId, line }, version) => saveLoanBalance(loanId, id, line, version),
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: balanceErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "finances",
      entity: "loan-balance",
      id,
      label,
      current: async () => {
        const balance = await findLoanBalanceRecord(id)
        return balance && { ...balance, label: loanBalanceLabel(balance), refusal: null }
      },
      run: ({ parentId }) => deleteLoanBalance(parentId, id),
      ctx,
      texts: WRITES.delete,
      errorMessage: ({ code }) =>
        `A loan keeps at least one outstanding balance (${code}): add the new one before deleting this one, or delete the loan.`,
      invalidate: revalidateAdminPages,
    }),
})
