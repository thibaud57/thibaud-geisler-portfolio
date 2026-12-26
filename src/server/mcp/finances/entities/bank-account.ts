import "server-only"
import { z } from "zod"

import { BankAccountKind } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { bankAccountIdSchema, companyIdSchema } from "@/lib/ids"
import type { BankAccountInput } from "@/lib/schemas/bank-account"
import {
  createBankAccount,
  deleteBankAccount,
  updateBankAccount,
  type BankAccountWriteError,
} from "@/server/finances/bank-accounts"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, joinHint } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  findAdminBankAccounts,
  findBankAccountLabel,
  type AdminBankAccount,
} from "@/server/queries/finances"

import { financeNotes, pastDayField, signedEurosField } from "../fields"
import { bankAccountView } from "../views"
import { mergedUpdate, STALE_MESSAGE, type Refused } from "../write"

const entityField = z
  .literal("bank-account")
  .describe('Type of finance record: always "bank-account" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  name: z.string().trim().min(1).describe('Name of the account (e.g. "Compte courant").'),
  companyId: companyIdSchema.describe("Id of the bank, from crm_search (entity company)."),
  kind: z
    .enum(BankAccountKind)
    .describe(
      "PRO (business), PERSO (personal) or PROVISION (money set aside for taxes and levies).",
    ),
  balance: signedEurosField("Balance in euros (1250.5), negative for an overdraft, not cents."),
  balanceOn: pastDayField("Day the balance was read, YYYY-MM-DD, not in the future."),
  notes: financeNotes,
} as const

const createDataSchema = z
  .strictObject({ ...fieldShape, notes: fieldShape.notes.default(null) })
  .describe(
    "Fields of the bank account to create. Required: name, companyId, kind, balance and balanceOn.",
  )

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .superRefine(({ balance, balanceOn }, ctx) => {
    if (balance !== undefined && balanceOn === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["balanceOn"],
        message: "Send balanceOn with balance: the day the new balance was read.",
      })
    }
  })
  .describe("Fields to change. A field left out stays unchanged, null clears notes.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({ kind: z.enum(BankAccountKind).optional().describe("Only this kind.") })
    .describe("Filters.")
    .optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  bankAccountIdSchema.describe("Id of the bank account to update. Get it from finances_search."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  bankAccountIdSchema.describe("Id of the bank account to delete. Get it from finances_search."),
)

const storedInput = ({
  name,
  company,
  kind,
  balanceCents,
  balanceOn,
  notes,
}: AdminBankAccount): BankAccountInput => ({
  name,
  companyId: companyIdSchema.parse(company.id),
  kind,
  balanceCents,
  balanceOn,
  notes,
})

function bankAccountErrorMessage(error: BankAccountWriteError | Refused): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("finances", "bank-account")
    case "stale":
      return STALE_MESSAGE
    case "company_not_found":
      return "No company has this companyId (company_not_found). Find the bank with crm_search (entity company), or ask the owner for its id, then call the tool again."
    case "refused":
      return error.message
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "finances", key: "bank_account", noun: "bank account" },
  "Call finances_search with its name to check whether it was created before retrying.",
)

const findBankAccount = async (id: string) =>
  (await findAdminBankAccounts()).find((account) => account.id === id) ?? null

export const bankAccountEntity = defineEntity({
  entity: "bank-account",
  docs: {
    search: "a bank account by its name or its bank",
    fetch: "For a bank account: name, bank, kind, balance, the day of that balance and notes.",
    queryRow: "for a bank account (filter kind) its id and the same fields as finances_fetch",
    querySort: "Bank accounts are sorted by name: asc (default) or desc.",
    create:
      "For a bank account: name, companyId (the bank), kind, balance and balanceOn are required. Only the latest balance is kept, without history.",
    update:
      "For a bank account: a new balance replaces the previous one, so send its balanceOn with it.",
    delete: "A bank account is named by its name.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const accounts = await findAdminBankAccounts()
    return accounts
      .filter(({ name, company }) => matchesSearch(needle, name, company.name))
      .map(({ id, name, company, kind }) => ({
        entity: "bank-account" as const,
        id,
        label: name,
        hint: joinHint(company.name, kind),
      }))
  },
  async fetch(id) {
    const account = await findBankAccount(id)
    return account && bankAccountView(account)
  },
  labelOf: (id) => findBankAccountLabel(bankAccountIdSchema.parse(id)),
  querySchema,
  async query({ filters = {}, order, limit, offset }) {
    const accounts = (await findAdminBankAccounts()).filter(
      ({ kind }) => filters.kind === undefined || kind === filters.kind,
    )
    return pageOf(accounts, { order, limit, offset }, bankAccountView)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { balance, ...input } = data
    return writeRecord({
      run: () => createBankAccount({ ...input, balanceCents: balance }),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: bankAccountErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { balance, ...patch } = fields
    return writeRecord({
      run: () =>
        mergedUpdate({
          read: () => findBankAccount(id),
          merge: (current) => ({
            ...storedInput(current),
            ...patch,
            balanceCents: balance ?? current.balanceCents,
          }),
          write: (input, version) => updateBankAccount(id, input, version),
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: bankAccountErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "finances",
      entity: "bank-account",
      id,
      label,
      current: async () => {
        const account = await findBankAccountLabel(id)
        return account && { label: account.label, refusal: null }
      },
      run: () => deleteBankAccount(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
