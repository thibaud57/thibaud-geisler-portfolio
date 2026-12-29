import "server-only"
import { z } from "zod"

import { VatDeclarationKind } from "@/generated/prisma/browser"
import { vatRows, vatYear } from "@/lib/comptabilite/declaration-views"
import { VAT_DECLARATION_KIND_LABELS, vatPeriodLabel } from "@/lib/comptabilite/declarations"
import { parsePeriodId } from "@/lib/comptabilite/period-ids"
import { zonedToday } from "@/lib/date-time"
import { clearVatDeclaration, saveVatDeclaration } from "@/server/comptabilite/declarations"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { eurosField } from "@/server/mcp/money-fields"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { findVatDeclarationsForAdmin } from "@/server/queries/comptabilite"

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
import { deductibleEurosField } from "../fields"
import { vatPeriodView } from "../views"

const entityField = z
  .literal("vat-declaration")
  .describe('Type of accounting record: always "vat-declaration" here.')

export const periodKey = periodKeyOf("vat-declaration", (key) => {
  const period = parsePeriodId(key)
  return period?.kind === "vat" ? period : null
})

const fieldsSchema = z
  .strictObject({
    ...trackingShape,
    dueOn: trackingDay("Deadline, YYYY-MM-DD. null clears it."),
    otherDeductible: deductibleEurosField
      .nullable()
      .describe(
        "CA3 or CA12 only: deductible VAT that no recorded purchase carries, in euros (1000.5), 0 allowed. The VAT of the purchases is counted by itself: record one with comptabilite_create (entity purchase) instead of adding it here. null clears it.",
      ),
    deposit: eurosField
      .nullable()
      .describe(
        "Instalment (ACOMPTE_3514) already recorded only: its amount in euros. It cannot be cleared.",
      ),
  })
  .partial()
  .describe("Fields to record. A field left out stays unchanged, null clears it.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      ...periodFilterShape,
      kind: z
        .enum(VatDeclarationKind)
        .optional()
        .describe("Only this type: a CA3 or CA12 return, or the 3514 instalments."),
    })
    .describe("Filters.")
    .optional(),
  ...pageQueryShape,
})

const idField = periodKey.schema.describe("Key of the period, vat:<KIND>:YYYY-MM-DD.")

const updateSchema = updateSchemaWithoutDetailsOf(entityField, idField, fieldsSchema)

const deleteSchema = deleteSchemaOf(entityField, idField)

export const PERIOD_NOT_FOUND =
  "No VAT period has this key (period_not_found): the returns follow the VAT regime of the company, only ended periods exist and no tool adds an instalment. List the periods with comptabilite_query (entity vat-declaration): its notice says when the VAT return frequency is missing."

const MISSING_FREQUENCY =
  "The VAT return frequency is missing on the company of the owner, so no CA3 period can be deduced. Only the owner can fill it, in the admin, on the record of their company: tell them."

const WRITES = writeTexts(
  { prefix: "comptabilite", key: "vat_declaration", noun: "VAT declaration" },
  "Call comptabilite_fetch with the key of its period to check its record before retrying.",
)

async function readPeriods() {
  const now = new Date()
  const { periods, regimeIncomplete } = await findVatDeclarationsForAdmin(now)
  return {
    periods: vatRows(periods, zonedToday(now)).map((period) => ({
      ...period,
      label: vatPeriodLabel(period),
    })),
    regimeIncomplete,
  }
}

const listPeriods = async () => (await readPeriods()).periods

export const findPeriod = async (id: string) =>
  (await listPeriods()).find((period) => period.id === id) ?? null

export const vatDeclarationEntity = defineEntity({
  entity: "vat-declaration",
  docs: {
    search:
      'a VAT period by its label or its type (e.g. "Février 2027", "T2 2027", "Exercice 2026", "Acompte juillet 2027")',
    fetch:
      "For a VAT declaration, whose id is the key of its period (vat:<KIND>:YYYY-MM-DD): label, kind, periodStart, periodEnd, status (A_DECLARER, DECLAREE or PRELEVEE), overdue, due day (null until typed), base excluding tax, collected, selfAssessed (VAT due on the purchases invoiced without VAT by a foreign supplier) and its base selfAssessedBase, purchaseVat (deductible VAT of the purchases), of which equipmentVat (durable equipment) and lateVat (purchases of earlier periods), otherDeductible, deductible (purchaseVat plus otherDeductible), deposit (instalment only), depositsImputed (instalments taken off a CA12), payable (collected plus selfAssessed, minus deductible and depositsImputed, negative: a VAT credit), invoices, purchases, record (declaredOn, debitedOn, notes, fileName, or null when the period has none) and drift (null, or what the payments and purchases give now when it differs from the declared amounts). On a declared period, selfAssessedBase is 0 when the purchases no longer give the declared selfAssessed; equipmentVat and lateVat are 0 when they no longer give the declared selfAssessed or purchaseVat. Amounts are to the cent: the official forms take whole euros, so round each one once when reporting it.",
    queryRow:
      "for a VAT period (filters status, year, kind) its key as id and the same fields as comptabilite_fetch, with a notice beside the rows when the VAT return frequency is missing",
    querySort: PERIOD_SORT_DOC,
    create: CREATE_DOC,
    update:
      "For a VAT declaration: id is the key of the period, and the first update creates its record. otherDeductible goes on a CA3 or a CA12, deposit only on an instalment already recorded (no tool adds one). declaredOn freezes the base, the collected VAT, the self-assessed VAT and the VAT of the purchases, and attaches those purchases to the declaration, debitedOn needs declaredOn. Its receipt is attached with comptabilite_upload, once the period has a record.",
    delete:
      'A VAT declaration is named by the label of its period, copied as search or query returns it, case included ("Février 2027", "T2 2027", "Exercice 2026", "Acompte juillet 2027"). Deleting clears its record (dates, notes, receipt, frozen amounts, other deductible VAT) and releases its purchases: a period of the current regime stays, back to A_DECLARER with amounts computed again, a period outside it disappears, and an instalment disappears from its CA12 and cannot be recreated by any tool. A debited (PRELEVEE) record is only cleared by the owner, and a period without a record has nothing to delete.',
  },
  search: async (query) =>
    periodHits(
      "vat-declaration",
      await listPeriods(),
      query,
      ({ kind }) => `TVA · ${VAT_DECLARATION_KIND_LABELS[kind]}`,
    ),
  async fetch(id) {
    const period = await findPeriod(id)
    return period && vatPeriodView(period)
  },
  async labelOf(id) {
    const period = await findPeriod(id)
    return period && { label: period.label }
  },
  querySchema,
  async query({ filters = {}, order, limit, offset }) {
    const { periods, regimeIncomplete } = await readPeriods()
    const matching = periods
      .filter(matchesPeriod(filters, vatYear))
      .filter(({ kind }) => filters.kind === undefined || kind === filters.kind)
    return {
      ...pageOf(matching, { order, limit, offset }, vatPeriodView, { newestFirst: true }),
      // Sans lui, une périodicité manquante rendrait une liste vide muette.
      ...(regimeIncomplete && { notice: MISSING_FREQUENCY }),
    }
  },
  ...periodCreation(entityField),
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { otherDeductible, deposit, ...patch } = fields
    return writePeriod({
      id,
      debitedOn: fields.debitedOn,
      find: findPeriod,
      run: () => {
        const { declarationKind, periodStart } = periodKey.parse(id)
        return saveVatDeclaration(
          declarationKind,
          periodStart,
          { ...patch, otherDeductibleCents: otherDeductible, depositCents: deposit },
          null,
          { now: new Date() },
        )
      },
      ctx,
      texts: WRITES.update,
      periodNotFound: PERIOD_NOT_FOUND,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    clearPeriod({
      entity: "vat-declaration",
      id,
      label,
      find: findPeriod,
      run: () => {
        const { declarationKind, periodStart } = periodKey.parse(id)
        return clearVatDeclaration(declarationKind, periodStart)
      },
      ctx,
      texts: WRITES.delete,
    }),
})
