import "server-only"
import { z } from "zod"

import { LoanDirection, LoanKind } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { zonedToday } from "@/lib/date-time"
import { isPrivateLoan, latestBalance, loanCounterparty, phaseOn } from "@/lib/finances/loans"
import { companyIdSchema, loanIdSchema } from "@/lib/ids"
import type { LoanFormInput } from "@/lib/schemas/loan"
import { createLoan, deleteLoan, updateLoan, type LoanFormError } from "@/server/finances/loans"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, joinHint, presentCascade } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  findAdminLoan,
  findAdminLoans,
  findLoanLabel,
  type AdminLoan,
} from "@/server/queries/finances"

import { loanDeleteRefusal } from "../delete-refusals"
import {
  chargeDayField,
  eurosField,
  financeNotes,
  loanRateField,
  pastDayField,
  unsignedEurosField,
} from "../fields"
import { loanSummaryView, loanView } from "../views"
import {
  checkedWrite,
  COMPANY_NOT_FOUND_MESSAGE,
  mergedUpdate,
  STALE_MESSAGE,
  type Refused,
} from "../write"

const entityField = z.literal("loan").describe('Type of finance record: always "loan" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  name: z.string().trim().min(1).describe('Name of the loan (e.g. "Prêt travaux").'),
  kind: z
    .enum(LoanKind)
    .describe(
      "IMMOBILIER (mortgage), CONSOMMATION (consumer) or ENTRE_PROCHES (between relatives).",
    ),
  direction: z
    .enum(LoanDirection)
    .describe("EMPRUNTE (the owner borrows) or PRETE (the owner lends)."),
  companyId: companyIdSchema
    .nullable()
    .describe(
      "Id of the other party when it is a company (bank), from crm_search (entity company). Required unless kind is ENTRE_PROCHES, where it stays null.",
    ),
  counterpartyName: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .describe(
      'Name of the relative (e.g. "Jane Doe"): required for ENTRE_PROCHES, null otherwise.',
    ),
  capital: eurosField("Borrowed capital in euros (200000), not cents."),
  startedOn: dateColumnDay({
    example: "2027-01-05",
    description: "Day the loan started, YYYY-MM-DD, not after any of its outstanding balances.",
  }),
  chargeDay: chargeDayField,
  notes: financeNotes,
} as const

const createDataSchema = z
  .strictObject({
    ...fieldShape,
    companyId: fieldShape.companyId.default(null),
    counterpartyName: fieldShape.counterpartyName.default(null),
    notes: fieldShape.notes.default(null),
    balance: unsignedEurosField("Outstanding balance in euros (187500), not cents."),
    balanceOn: pastDayField("Day of that balance, YYYY-MM-DD, from startedOn to today."),
    payment: unsignedEurosField("Monthly payment without insurance, in euros (980), not cents."),
    insurance: unsignedEurosField("Monthly insurance in euros (25.5), not cents.").prefault(0),
    rate: loanRateField,
  })
  .describe(
    "Fields of the loan to create. Required: name, kind, direction, capital, startedOn, chargeDay, balance, balanceOn, payment, rate, and companyId or counterpartyName according to kind.",
  )

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe(
    "Fields to change. A field left out stays unchanged, null clears notes. Balances change through loan-balance, payment, insurance and rate through loan-phase.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      kind: z.enum(LoanKind).optional().describe("Only this kind."),
      direction: z.enum(LoanDirection).optional().describe("Only this direction."),
    })
    .describe("Filters.")
    .optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  loanIdSchema.describe("Id of the loan to update. Get it from finances_search."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  loanIdSchema.describe("Id of the loan to delete. Get it from finances_search."),
)

function counterpartyRefusal({ kind, companyId, counterpartyName }: LoanFormInput): string | null {
  if (isPrivateLoan(kind)) {
    return companyId === null && counterpartyName !== null
      ? null
      : "A loan between relatives (ENTRE_PROCHES) takes counterpartyName, the name of the relative, and no companyId."
  }
  return companyId !== null && counterpartyName === null
    ? null
    : "This kind of loan takes companyId (crm_search, entity company) and no counterpartyName."
}

// La contrepartie que le nouveau type n'a pas s'efface : envoyée par le patch, elle reste et se fait refuser.
const counterpartyDroppedBy = (kind: LoanKind) =>
  isPrivateLoan(kind) ? { companyId: null } : { counterpartyName: null }

// `updateLoan` réécrit le dernier restant dû et la phase du jour : ils lui sont rendus tels quels.
function storedInput(loan: AdminLoan, today: Date): LoanFormInput {
  const { on, balanceCents } = latestBalance(loan)
  const phase = phaseOn(loan.phases, today)
  const { name, kind, direction, company, counterpartyName } = loan
  const { capitalCents, startedOn, chargeDay, notes } = loan
  return {
    name,
    kind,
    direction,
    companyId: company && companyIdSchema.parse(company.id),
    counterpartyName,
    capitalCents,
    startedOn,
    chargeDay,
    notes,
    balanceCents,
    balanceOn: on,
    paymentCents: phase?.paymentCents ?? 0,
    insuranceCents: phase?.insuranceCents ?? 0,
    rateBp: phase?.rateBp ?? 0,
  }
}

function loanErrorMessage(error: LoanFormError | Refused): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("finances", "loan")
    case "stale":
      return STALE_MESSAGE
    case "company_not_found":
      return COMPANY_NOT_FOUND_MESSAGE
    case "balance_out_of_range":
    case "start_after_balance":
      return `No outstanding balance can be dated before startedOn or after today (${error.code}). At creation, send a balanceOn from startedOn to today. On an update, send an earlier startedOn: finances_fetch lists the balances with their days.`
    case "refused":
      return error.message
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "finances", key: "loan", noun: "loan" },
  "Call finances_search with its name to check whether it was created before retrying.",
)

export const loanEntity = defineEntity({
  entity: "loan",
  docs: {
    search: "a loan by its name or its lender or borrower",
    fetch:
      "For a loan: name, kind, direction, company or counterpartyName, capital, startedOn, chargeDay, currentPayment (insurance included, null once repaid), projectedEndOn (computed from the latest balance and the phases, null when it cannot be), notes, and its phases, outstanding balances and documents, each with the label that names it.",
    queryRow:
      "for a loan (filters kind, direction) its id and the same fields as finances_fetch, without notes, phases, balances and documents",
    querySort: "Loans are sorted by name: asc (default) or desc.",
    create:
      "For a loan: name, kind, direction, capital, startedOn, chargeDay and its situation (balance, balanceOn, payment, rate) are required, insurance defaults to 0. Give companyId, except between relatives (ENTRE_PROCHES), which takes counterpartyName. It is created with that balance and one AMORTISSEMENT phase from startedOn: record a deferral or a suspension as a loan-phase. Its documents are added afterwards with finances_upload.",
    update:
      "For a loan: its own fields only. Its balances change through loan-balance, its payment, insurance and rate through loan-phase. Changing startedOn does not move its first phase: change that phase through loan-phase.",
    delete:
      "A loan is named by its name: its phases and balances go with it. A loan that carries a document is refused to an agent.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const loans = await findAdminLoans()
    return loans
      .filter((loan) => matchesSearch(needle, loan.name, loanCounterparty(loan)))
      .map((loan) => ({
        entity: "loan" as const,
        id: loan.id,
        label: loan.name,
        hint: joinHint(loanCounterparty(loan), loan.kind, loan.direction),
      }))
  },
  async fetch(id) {
    const loan = await findAdminLoan(loanIdSchema.parse(id))
    return loan && loanView(loan, zonedToday(new Date()))
  },
  labelOf: (id) => findLoanLabel(loanIdSchema.parse(id)),
  querySchema,
  async query({ filters = {}, order, limit, offset }) {
    const today = zonedToday(new Date())
    const loans = (await findAdminLoans()).filter(
      ({ kind, direction }) =>
        (filters.kind === undefined || kind === filters.kind) &&
        (filters.direction === undefined || direction === filters.direction),
    )
    return pageOf(loans, { order, limit, offset }, (loan) => loanSummaryView(loan, today))
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { capital, balance, payment, insurance, rate, ...input } = data
    return writeRecord({
      run: () =>
        checkedWrite(
          {
            ...input,
            capitalCents: capital,
            balanceCents: balance,
            paymentCents: payment,
            insuranceCents: insurance,
            rateBp: rate,
          },
          counterpartyRefusal,
          createLoan,
        ),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: loanErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { capital, ...patch } = fields
    const today = zonedToday(new Date())
    return writeRecord({
      run: () =>
        mergedUpdate({
          read: () => findAdminLoan(id),
          merge: (current) => {
            const stored = storedInput(current, today)
            return {
              ...stored,
              ...(patch.kind && counterpartyDroppedBy(patch.kind)),
              ...patch,
              capitalCents: capital ?? stored.capitalCents,
            }
          },
          check: counterpartyRefusal,
          write: (input, version) => updateLoan(id, input, version, today),
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: loanErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "finances",
      entity: "loan",
      id,
      label,
      current: async () => {
        const loan = await findAdminLoan(id)
        return loan && { ...loan, label: loan.name, refusal: loanDeleteRefusal(loan) }
      },
      run: ({ version }) => deleteLoan(id, version),
      ctx,
      texts: WRITES.delete,
      errorMessage: () => STALE_MESSAGE,
      invalidate: revalidateAdminPages,
      // Phases et restants dus lus avant la suppression : la cascade les emporte sans les rendre.
      cascade: (_, { phases, balances }) =>
        presentCascade([
          { entity: "loan-phase", ids: phases.map((phase) => phase.id) },
          { entity: "loan-balance", ids: balances.map((balance) => balance.id) },
        ]),
    }),
})
