import "server-only"
import { z } from "zod"

import { PurchaseCategory, PurchaseVatKind } from "@/generated/prisma/browser"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { assertNever } from "@/lib/assert-never"
import { purchaseYear } from "@/lib/comptabilite/purchase-views"
import {
  PROFESSIONAL_SHARE_RANGE,
  PURCHASE_STATUS_LABELS,
  SMALL_GIFT_LIMIT_EUROS,
} from "@/lib/comptabilite/purchases"
import { dateColumnIsoDay } from "@/lib/date-time"
import { expenseIdSchema, purchaseIdSchema, type PurchaseId } from "@/lib/ids"
import { keysOf } from "@/lib/keys-of"
import type { PurchaseUpdateInput } from "@/lib/schemas/purchase"
import {
  createPurchase,
  deletePurchase,
  updatePurchase,
  type PurchaseWriteError,
} from "@/server/comptabilite/purchases"
import { notes, optionalText } from "@/server/mcp/crm/fields"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, fileCascade, joinHint } from "@/server/mcp/entity-definition"
import { requiredEurosField } from "@/server/mcp/money-fields"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import type { MissionFileError } from "@/server/missions/storage"
import {
  findPurchasesForAdmin,
  findPurchaseState,
  type AdminPurchase,
} from "@/server/queries/comptabilite"
import { fail, type DomainResult } from "@/server/result"

import { purchaseDeleteRefusal, UNPAY_PURCHASE_REFUSAL } from "../delete-refusals"
import { purchaseVatField } from "../fields"
import { purchaseSummaryView, purchaseView } from "../views"

const entityField = z
  .literal("purchase")
  .describe('Type of accounting record: always "purchase" here.')

const day = (description: string) => dateColumnDay({ example: "2027-01-12", description })

const { min: SHARE_MIN, max: SHARE_MAX } = PROFESSIONAL_SHARE_RANGE
const SHARE_MESSAGE = `professionalShare is a whole percentage from ${SHARE_MIN} to ${SHARE_MAX}.`

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  label: z.string().trim().min(1).describe('What was bought (e.g. "Écran 27 pouces").'),
  supplier: z.string().trim().min(1).describe("Name of the supplier, as printed on the invoice."),
  invoiceNumber: optionalText(
    "Number printed on the supplier's invoice, unique for a supplier. Leave it out when the document has none.",
  ),
  category: z
    .enum(PurchaseCategory)
    .describe(
      `Kind of expense, which sets the VAT that can be recovered. None for TRANSPORT (passenger transport: train, plane, taxi), HOTEL (a hotel for the owner), VEHICULE (a passenger car: purchase, rental, upkeep, parts) and CADEAU (gift). 80 % for CARBURANT (petrol or diesel of a passenger car). All of it for MATERIEL (durable equipment), LOGICIEL, TELECOM, ASSURANCE, REPAS, FORMATION, HONORAIRES and AUTRE. Parcels, parking, a hotel paid for a client and a gift of ${SMALL_GIFT_LIMIT_EUROS} € including tax at most per person and per year go in AUTRE.`,
    ),
  vatKind: z
    .enum(PurchaseVatKind)
    .describe(
      "FACTUREE: French VAT is printed on the invoice, send it in vat. AUTOLIQUIDEE: a foreign supplier invoices without VAT, the owner declares it at 20 % of ht. SANS_TVA: nothing to recover (insurance, supplier in franchise, foreign VAT invoiced). French VAT charged through the EU one-stop shop (OSS) by a supplier without a French VAT number counts as foreign VAT: send SANS_TVA with ht set to the amount paid.",
    ),
  ht: requiredEurosField.describe(
    "Total excluding tax in euros (1000.5). With SANS_TVA, the amount paid.",
  ),
  vat: purchaseVatField
    .nullable()
    .describe(
      "FACTUREE only: VAT amount printed on the invoice, in euros (200.5). Leave it out or null otherwise.",
    ),
  professionalShare: z
    .number()
    .int(SHARE_MESSAGE)
    .min(SHARE_MIN, SHARE_MESSAGE)
    .max(SHARE_MAX, SHARE_MESSAGE)
    .describe("Part of the use that is professional, in percent from 1 to 100. Under 10, no VAT."),
  issuedOn: day("Issue day of the invoice, YYYY-MM-DD."),
  paidOn: day("Day it was paid, YYYY-MM-DD, not in the future. null: not paid.").nullable(),
  expenseId: expenseIdSchema
    .nullable()
    .describe(
      "Id of the budget line this purchase belongs to, from finances_search (entity expense). Only an expense of usage PRO fits. null: none.",
    ),
  notes: notes(),
} as const

const createDataSchema = z
  .strictObject({
    ...fieldShape,
    invoiceNumber: fieldShape.invoiceNumber.default(null),
    // `prefault` : un `default` posé sur un codec ou un pipe disparaît du schéma que voit l'agent.
    vat: fieldShape.vat.prefault(null),
    professionalShare: fieldShape.professionalShare.default(100),
    paidOn: fieldShape.paidOn.prefault(null),
    expenseId: fieldShape.expenseId.default(null),
    notes: fieldShape.notes.default(null),
  })
  .describe(
    "Fields of the purchase to create. Required: label, supplier, category, vatKind, ht and issuedOn, plus vat with FACTUREE.",
  )

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe(
    "Fields to change. A field left out stays unchanged, null clears invoiceNumber, vat, paidOn, expenseId and notes.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      status: z
        .enum(keysOf(PURCHASE_STATUS_LABELS))
        .optional()
        .describe(
          "A_RECUPERER (VAT to recover), RECUPEREE (counted by a VAT declaration), SANS_FACTURE (invoice file missing) or NON_RECUPERABLE.",
        ),
      category: z.enum(PurchaseCategory).optional().describe("Only this category."),
      year: z.number().int().optional().describe("Year of the issue day."),
    })
    .describe("Filters.")
    .optional(),
  ...pageQueryShape,
})

type PurchaseFilters = NonNullable<z.output<typeof querySchema>["filters"]>

const matchesFilters =
  ({ status, category, year }: PurchaseFilters) =>
  (purchase: AdminPurchase): boolean =>
    (status === undefined || purchase.status === status) &&
    (category === undefined || purchase.category === category) &&
    (year === undefined || purchaseYear(purchase) === year)

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  purchaseIdSchema.describe("Id of the purchase to update. Get it from comptabilite_search."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  purchaseIdSchema.describe("Id of the purchase to delete. Get it from comptabilite_search."),
)

const STALE_PURCHASE =
  "The purchase changed in the meantime. Call comptabilite_fetch to read it, then call the tool again."

// `paid_kept` : refus propre aux agents, que le domaine n'a pas.
type AgentWriteError = PurchaseWriteError | MissionFileError | { code: "paid_kept" }

function purchaseErrorMessage(error: AgentWriteError): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("comptabilite", "purchase")
    case "invoice_taken":
      return "A purchase of this supplier already has this invoice number (invoice_taken). Call comptabilite_search with this number to find it: change it with comptabilite_update instead of recording it twice, or correct invoiceNumber."
    case "vat_required":
      return "vatKind FACTUREE needs its amount (vat_required): send vat, the VAT printed on the invoice. If the invoice bears no French VAT, send vatKind AUTOLIQUIDEE or SANS_TVA instead."
    case "vat_not_allowed":
      return "Only vatKind FACTUREE takes an amount (vat_not_allowed): leave vat out, or send vatKind FACTUREE if French VAT is printed on the invoice."
    case "vat_too_high":
      return "vat exceeds 20 % of ht (vat_too_high): a total or the amount excluding tax was probably sent as vat. Read the VAT amount on the invoice again."
    case "paid_in_future":
      return "paidOn cannot be a future day (paid_in_future). Leave it null until the payment is made."
    case "paid_kept":
      return UNPAY_PURCHASE_REFUSAL
    case "expense_not_found":
      return "No expense has this expenseId (expense_not_found). Find it with finances_search (entity expense) or ask the owner for its id, then call the tool again."
    case "expense_not_professional":
      return "The expense of this expenseId is not of usage PRO (expense_not_professional), and only a professional budget line takes a purchase. Send the id of a PRO expense, or leave expenseId out."
    case "stale":
      return STALE_PURCHASE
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
  { prefix: "comptabilite", key: "purchase", noun: "purchase" },
  "Call comptabilite_search with its label or invoice number to check whether it was created before retrying.",
)

const listPurchases = () => findPurchasesForAdmin(new Date())

const findPurchase = async (id: string) =>
  (await listPurchases()).find((purchase) => purchase.id === id) ?? null

const updateUnlessPaymentKept = async (
  id: PurchaseId,
  patch: PurchaseUpdateInput,
): Promise<DomainResult<{ id: PurchaseId }, AgentWriteError>> => {
  if (patch.paidOn !== null) return updatePurchase(id, patch, null, new Date())

  const read = await findPurchaseState(id)
  // La version lue fait refuser l'écriture quand une déclaration rattache l'achat entre-temps.
  return read?.attached
    ? fail({ code: "paid_kept" })
    : updatePurchase(id, patch, null, new Date(), read?.version)
}

export const purchaseEntity = defineEntity({
  entity: "purchase",
  docs: {
    search: "a purchase by its label, its supplier or its invoice number",
    fetch:
      "For a purchase (an expense of the business): label, supplier, invoiceNumber, category, vatKind, ht, vat (computed at 20 % of ht when AUTOLIQUIDEE), ttc, professionalShare, recoverable (the VAT that can be deducted), awaited (the VAT its missing invoice file would make recoverable, 0 once the file is attached), status (A_RECUPERER, RECUPEREE, SANS_FACTURE or NON_RECUPERABLE), attached (true once a VAT declaration holds it), issue and payment days, vatPeriod (key and label of the VAT period that counts it, or null), expenseId (its budget line, or null), notes and fileName.",
    queryRow:
      "for a purchase (filters status, category, year of the issue day) its id and the same fields as comptabilite_fetch, without notes and fileName",
    querySort:
      "Purchases are sorted by their issue day: asc (default) from the oldest, desc from the most recent.",
    create:
      "For a purchase: read the VAT on the document. vatKind FACTUREE with the printed vat when French VAT is charged, AUTOLIQUIDEE without vat for a foreign supplier who invoices without VAT, SANS_TVA with ht set to the amount paid when a foreign VAT was invoiced. professionalShare defaults to 100. Its invoice file is attached afterwards with comptabilite_upload: without it, no VAT is counted.",
    update:
      "For a purchase: the same rules as at creation apply, checked against its stored values. Leaving FACTUREE drops the stored vat, moving to it needs vat. An agent cannot clear paidOn on a purchase attached to a declaration. Its invoice file is attached or replaced with comptabilite_upload.",
    delete:
      "A purchase is named by its label, and is deleted with its invoice file. A purchase attached to a VAT declaration (attached true, whatever its status) is only deleted by the owner.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const purchases = await listPurchases()
    return purchases
      .filter(({ label, supplier, invoiceNumber }) =>
        matchesSearch(needle, label, supplier, invoiceNumber),
      )
      .map(({ id, label, supplier, invoiceNumber, issuedOn }) => ({
        entity: "purchase" as const,
        id,
        label,
        hint: joinHint(supplier, invoiceNumber, dateColumnIsoDay(issuedOn)),
      }))
  },
  async fetch(id) {
    const purchase = await findPurchase(id)
    return purchase && purchaseView(purchase)
  },
  async labelOf(id) {
    const purchase = await findPurchaseState(purchaseIdSchema.parse(id))
    return purchase && { label: purchase.label }
  },
  querySchema,
  async query({ filters = {}, order, limit, offset }) {
    const purchases = (await listPurchases()).filter(matchesFilters(filters))
    return pageOf(purchases, { order, limit, offset }, purchaseSummaryView, { newestFirst: true })
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { ht, vat, ...input } = data
    return writeRecord({
      run: () => createPurchase({ ...input, htCents: ht, vatCents: vat }, null, new Date()),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: purchaseErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { ht, vat, ...patch } = fields
    return writeRecord({
      run: () => updateUnlessPaymentKept(id, { ...patch, htCents: ht, vatCents: vat }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: purchaseErrorMessage,
      invalidate: revalidateAdminPages,
      logged: ({ id: written }) => ({ id: written }),
      rendered: ({ id: written }) => ({ id: written }),
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) => {
    // Une seule lecture pour la garde et la version : rattaché entre-temps par une déclaration, l'achat reste.
    const read = findPurchaseState(id)
    return deleteRecord({
      prefix: "comptabilite",
      entity: "purchase",
      id,
      label,
      current: async () => {
        const purchase = await read
        return purchase && { label: purchase.label, refusal: purchaseDeleteRefusal(purchase) }
      },
      run: async () => deletePurchase(id, (await read)?.version),
      ctx,
      texts: WRITES.delete,
      errorMessage: () => STALE_PURCHASE,
      invalidate: revalidateAdminPages,
      cascade: ({ removedFile }) => fileCascade(removedFile === null ? [] : [removedFile]),
    })
  },
})
