import "server-only"
import { z } from "zod"

import { InvoiceUnit } from "@/generated/prisma/browser"
import { normalizeForSearch, matchesSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { INVOICE_STATUSES } from "@/lib/comptabilite/invoices"
import { toMonthValue } from "@/lib/crm/opportunities"
import { activityReportIdSchema, invoiceIdSchema, opportunityIdSchema } from "@/lib/ids"
import { POSTGRES_INT_MAX } from "@/lib/schemas/fields"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import {
  createInvoice,
  deleteInvoice,
  updateInvoice,
  type InvoiceWriteError,
} from "@/server/comptabilite/invoices"
import { notes } from "@/server/mcp/crm/fields"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, fileCascade, joinHint } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { eurosField, percentField } from "@/server/mcp/money-fields"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import type { MissionFileError } from "@/server/missions/storage"
import {
  findInvoiceNumber,
  findInvoicesForAdmin,
  type AdminInvoice,
} from "@/server/queries/comptabilite"

import { quantityField } from "../fields"
import { invoiceSummaryView, invoiceView } from "../views"

const entityField = z
  .literal("invoice")
  .describe('Type of accounting record: always "invoice" here.')

const day = (description: string) => dateColumnDay({ example: "2027-01-31", description })

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  number: z
    .string()
    .trim()
    .min(1)
    .describe(
      'Number printed on the invoice: F, year and month of issuedOn, hyphen, rank (e.g. "F202701-1"). Unique.',
    ),
  issuedOn: day("Issue day, YYYY-MM-DD, not before the invoiced month."),
  paidOn: day(
    "Day the payment was received, YYYY-MM-DD, not before issuedOn and not in the future. null: not paid.",
  ).nullable(),
  unit: z
    .enum(InvoiceUnit)
    .describe(
      "Unit of quantity: JOUR (days) or HEURE (hours). Send HEURE when the invoice counts hours.",
    ),
  quantity: quantityField.describe(
    "Days or hours billed, according to unit, two decimals at most. Only days can be taken from the report: required with HEURE.",
  ),
  dailyRate: z
    .number()
    .int()
    .min(1)
    .max(POSTGRES_INT_MAX)
    .describe(
      "Daily rate in euros, a positive integer. An hourly line is billed at a seventh of it.",
    ),
  vatRate: percentField
    .nullable()
    .describe(
      "VAT rate in percent (20 for 20 %). 0: reverse charge. null: no VAT (franchise, article 293 B).",
    ),
  vatBase: eurosField
    .nullable()
    .describe(
      "Mixed invoice only: part of the total excluding tax that bears VAT, in euros (5000.5). Needs a positive vatRate. null: the whole total.",
    ),
  notes: notes(),
} as const

const createDataSchema = z
  .strictObject({
    activityReportId: activityReportIdSchema.describe(
      "Id of the activity report (CRA) billed. Get it from missions_query (entity activity-report) on the mission.",
    ),
    number: fieldShape.number,
    issuedOn: fieldShape.issuedOn,
    // `prefault` : un `default` posé sur un codec ou un pipe disparaît du schéma que voit l'agent.
    paidOn: fieldShape.paidOn.prefault(null),
    unit: fieldShape.unit.default("JOUR"),
    quantity: fieldShape.quantity.optional(),
    dailyRate: fieldShape.dailyRate.optional(),
    // Sans défaut : un oubli enregistrerait une facture sans TVA.
    vatRate: fieldShape.vatRate,
    vatBase: fieldShape.vatBase.prefault(null),
    notes: fieldShape.notes.default(null),
  })
  .describe(
    "Fields of the invoice to create. Required: activityReportId, number, issuedOn and vatRate (null when the invoice bears no VAT). dailyRate defaults to the rate of the phase. quantity defaults to the worked days of the report with unit JOUR only, and is required with HEURE.",
  )

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe(
    "Fields to change. A field left out stays unchanged, null clears paidOn, vatRate, vatBase and notes.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      status: z
        .enum(INVOICE_STATUSES)
        .optional()
        .describe("PAYEE (paid), EN_ATTENTE (not paid, not due yet) or EN_RETARD (overdue)."),
      unpaid: z
        .boolean()
        .optional()
        .describe("true: only the invoices not paid, overdue or not. false: only the paid ones."),
      year: z
        .number()
        .int()
        .optional()
        .describe(
          "Year of the invoiced month (the month of the work), not of the issue or the payment.",
        ),
      missionId: opportunityIdSchema
        .optional()
        .describe("Only this mission. Get it from missions_search."),
    })
    .describe("Filters.")
    .optional(),
  ...pageQueryShape,
})

type InvoiceFilters = NonNullable<z.output<typeof querySchema>["filters"]>

const matchesFilters =
  ({ status, unpaid, year, missionId }: InvoiceFilters) =>
  (invoice: AdminInvoice): boolean =>
    (status === undefined || invoice.status === status) &&
    (unpaid === undefined || (invoice.paidOn === null) === unpaid) &&
    (year === undefined || invoice.month.getUTCFullYear() === year) &&
    (missionId === undefined || invoice.opportunityId === missionId)

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  invoiceIdSchema.describe("Id of the invoice to update. Get it from comptabilite_search."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  invoiceIdSchema.describe("Id of the invoice to delete. Get it from comptabilite_search."),
)

// Le même refus du domaine couvre trois situations, que seul l'appel distingue.
const MISSING_QUANTITY = {
  JOUR: "This report has no worked day (quantity_required): stop, there is nothing to bill. Do not invent a quantity.",
  HEURE:
    "Send quantity (quantity_required): the hours printed on the invoice, since the report counts days only.",
} as const satisfies Record<InvoiceUnit, string>

const NEW_UNIT_QUANTITY =
  "Send quantity with the new unit (quantity_required): the stored quantity is in the other unit."

function invoiceErrorMessage(
  error: InvoiceWriteError | MissionFileError,
  quantityRequired: string,
): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("comptabilite", "invoice")
    case "report_not_found":
      return "No activity report has this activityReportId (report_not_found). List the reports of the mission with missions_query (entity activity-report), then call the tool again."
    case "opportunity_not_accepted":
      return "The opportunity of this report is not a freelance mission (status ACCEPTEE and contract FREELANCE), so it cannot be billed. If it is one, fix it with crm_update, then call the tool again."
    case "invoice_exists":
      return "An invoice already bills this month of the mission (invoice_exists). Find it with comptabilite_query (entity invoice, filters.missionId), then change it with comptabilite_update."
    case "number_taken":
      return "Another invoice already has this number (number_taken). Call comptabilite_search with this number to find it, then send the number printed on this invoice."
    case "number_invalid":
      return 'The number must be F, the year and month on six digits, a hyphen, then the rank from 1 to 9999 without a leading zero, e.g. "F202701-1" (number_invalid).'
    case "number_month_mismatch":
      return "The year and month of the number must be those of issuedOn (number_month_mismatch). Correct one of the two: on an update that sends only one, the stored value counts."
    case "quantity_required":
      return quantityRequired
    case "vat_base_without_rate":
      return "vatBase needs a positive vatRate (vat_base_without_rate). Send vatRate too, or vatBase null."
    case "vat_base_exceeds_total":
      return "vatBase cannot exceed the total excluding tax (vat_base_exceeds_total). Check quantity, dailyRate and vatBase."
    case "issued_before_month":
      return "issuedOn cannot be before the invoiced month (issued_before_month). Check the issue date printed on the invoice. On a creation, check too that activityReportId is the report of the month billed (missions_query, entity activity-report)."
    case "paid_before_issue":
      return "paidOn cannot be before issuedOn (paid_before_issue)."
    case "paid_in_future":
      return "paidOn cannot be a future day (paid_in_future). Leave it null until the payment is received."
    case "stale":
      return "The invoice changed in the meantime. Call comptabilite_fetch to read it, then call the tool again."
    // La création et la modification n'envoient aucun fichier (`_upload` s'en charge) : ces codes ne sortent pas d'ici.
    case "file_type_not_allowed":
    case "file_empty":
    case "file_too_large":
    case "file_type_mismatch":
      return `The file was refused (${error.code}).`
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "comptabilite", key: "invoice", noun: "invoice" },
  "Call comptabilite_search with its number to check whether it was created before retrying.",
)

const listInvoices = async () => (await findInvoicesForAdmin(new Date())).invoices

export const findInvoice = async (id: string) =>
  (await listInvoices()).find((invoice) => invoice.id === id) ?? null

export const invoiceEntity = defineEntity({
  entity: "invoice",
  docs: {
    search: "an invoice by its number, its contractor or its final client",
    fetch:
      'For an invoice: number, mission, invoiced month, issue, due and payment days, status, unit, quantity, daily rate, VAT rate and base, amounts (excluding tax, VAT, including tax, and after contributions and tax provision, or { kind: "rate_missing" } when no contribution rate is recorded for its date), applied rate, contractor, client, phase, notes and file name.',
    queryRow:
      "for an invoice (filters status, unpaid, year of the invoiced month, missionId) its id, number, missionId, invoiced month, issue, due and payment days, status, unit, quantity, daily rate, VAT rate, amounts, contractor and client, with missingRanks beside the rows: the ranks absent from the numbering of all the invoices, whatever the filters (empty when there is no gap)",
    querySort:
      "Invoices are sorted by the rank of their number: asc (default) from the oldest, desc from the most recent.",
    create:
      "For an invoice: activityReportId, number, issuedOn and vatRate are required: read vatRate on the invoice, null only when it bears no VAT. It bills one report, a month of a mission has one invoice, and the contractor is the one of the phase. unit defaults to JOUR: send HEURE when the invoice counts hours. quantity is taken from the worked days of the report with JOUR only, and is required with HEURE. dailyRate defaults to the rate of the phase. Its PDF is attached afterwards with comptabilite_upload.",
    update:
      "For an invoice: the same rules as at creation apply, checked against its stored values when you send one field only. A new unit needs its quantity. Its report and its mission cannot change. Its PDF is attached or replaced with comptabilite_upload.",
    delete: "An invoice is named by its number, and is deleted with its PDF.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const invoices = await listInvoices()
    return invoices
      .filter(({ number, contractor, client }) =>
        matchesSearch(needle, number, contractor.name, client?.name),
      )
      .map(({ id, number, contractor, client, month }) => ({
        entity: "invoice" as const,
        id,
        label: number,
        hint: joinHint(contractor.name, client?.name, toMonthValue(month)),
      }))
  },
  async fetch(id) {
    const invoice = await findInvoice(id)
    return invoice && invoiceView(invoice)
  },
  async labelOf(id) {
    const invoice = await findInvoiceNumber(invoiceIdSchema.parse(id))
    return invoice && { label: invoice.number }
  },
  querySchema,
  async query({ filters = {}, order, limit, offset }) {
    const { invoices, missingRanks } = await findInvoicesForAdmin(new Date())
    const matching = invoices.filter(matchesFilters(filters))
    return {
      ...pageOf(matching, { order, limit, offset }, invoiceSummaryView, { newestFirst: true }),
      missingRanks,
    }
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { vatRate, vatBase, ...input } = data
    return writeRecord({
      run: () =>
        createInvoice({ ...input, vatRateBp: vatRate, vatBaseCents: vatBase }, null, new Date()),
      ctx,
      texts: WRITES.create,
      logContext: { activityReportId: input.activityReportId },
      errorMessage: (error) => invoiceErrorMessage(error, MISSING_QUANTITY[input.unit]),
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { vatRate, vatBase, ...patch } = fields
    return writeRecord({
      run: () =>
        updateInvoice(
          id,
          { ...patch, vatRateBp: vatRate, vatBaseCents: vatBase },
          null,
          new Date(),
        ),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: (error) => invoiceErrorMessage(error, NEW_UNIT_QUANTITY),
      invalidate: revalidateAdminPages,
      logged: ({ id: written }) => ({ id: written }),
      rendered: ({ id: written }) => ({ id: written }),
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "comptabilite",
      entity: "invoice",
      id,
      label,
      current: async () => {
        const invoice = await findInvoice(id)
        return invoice && { label: invoice.number, refusal: null }
      },
      run: () => deleteInvoice(id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
      cascade: ({ removedFile }) => fileCascade(removedFile === null ? [] : [removedFile]),
    }),
})
