import "server-only"
import { z } from "zod"

import { PlacementCategory, PlacementStatus } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { zonedToday } from "@/lib/date-time"
import { companyIdSchema, placementIdSchema } from "@/lib/ids"
import type { PlacementInput } from "@/lib/schemas/placement"
import {
  createPlacement,
  deletePlacement,
  updatePlacement,
  type PlacementFormError,
} from "@/server/finances/placements"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, joinHint, presentCascade } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  findAdminPlacement,
  findAdminPlacements,
  findPlacementLabel,
  type AdminPlacement,
} from "@/server/queries/finances"

import { placementDeleteRefusal } from "../delete-refusals"
import { chargeDayField, financeNotes, shareField, unsignedEurosField } from "../fields"
import { placementSummaryView, placementView } from "../views"
import { COMPANY_NOT_FOUND_MESSAGE, mergedUpdate, STALE_MESSAGE, type Refused } from "../write"

const entityField = z
  .literal("placement")
  .describe('Type of finance record: always "placement" here.')

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  name: z.string().trim().min(1).describe('Name of the placement (e.g. "PEA Acme").'),
  companyId: companyIdSchema.describe(
    "Id of the institution that holds it, from crm_search (entity company).",
  ),
  category: z
    .enum(PlacementCategory)
    .describe("ACTIONS (shares), OR (gold), CRYPTO, EPARGNE (savings) or RETRAITE (retirement)."),
  vehicle: z
    .string()
    .trim()
    .min(1)
    .describe('Vehicle of the placement (e.g. "PEA" or "Assurance vie").'),
  monthlyPayment: unsignedEurosField("Monthly payment in euros (500), not cents. 0: none."),
  // `describe` avant `nullable` : après, la description du champ commun resterait à côté.
  paymentDay: chargeDayField
    .describe(
      "Day of the month of the payment, 1 to 31, required with a monthlyPayment above 0. null: none.",
    )
    .nullable(),
  targetShare: shareField
    .describe(
      "Target share in percent, a whole number from 1 to 100: required for ACTIONS, OR and CRYPTO, null for EPARGNE and RETRAITE.",
    )
    .nullable(),
  status: z.enum(PlacementStatus).describe("EN_COURS (running), EN_PAUSE (paused) or CLOTURE."),
  notes: financeNotes,
} as const

const createDataSchema = z
  .strictObject({
    ...fieldShape,
    monthlyPayment: fieldShape.monthlyPayment.prefault(0),
    paymentDay: fieldShape.paymentDay.default(null),
    targetShare: fieldShape.targetShare.default(null),
    status: fieldShape.status.default("EN_COURS"),
    notes: fieldShape.notes.default(null),
  })
  .describe("Fields of the placement to create. Required: name, companyId, category and vehicle.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe(
    "Fields to change. A field left out stays unchanged, null clears paymentDay, targetShare and notes.",
  )

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({
      category: z.enum(PlacementCategory).optional().describe("Only this category."),
      status: z.enum(PlacementStatus).optional().describe("Only this status."),
    })
    .describe("Filters.")
    .optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  placementIdSchema.describe("Id of the placement to update. Get it from finances_search."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  placementIdSchema.describe("Id of the placement to delete. Get it from finances_search."),
)

const storedInput = ({
  name,
  company,
  category,
  vehicle,
  monthlyPaymentCents,
  paymentDay,
  targetShare,
  status,
  notes,
}: AdminPlacement): PlacementInput => ({
  name,
  companyId: companyIdSchema.parse(company.id),
  category,
  vehicle,
  monthlyPaymentCents,
  paymentDay,
  targetShare,
  status,
  notes,
})

function placementErrorMessage(error: PlacementFormError | Refused): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("finances", "placement")
    case "stale":
      return STALE_MESSAGE
    case "company_not_found":
      return COMPANY_NOT_FOUND_MESSAGE
    case "payment_day_missing":
      return "A monthlyPayment above 0 needs its day (payment_day_missing): send paymentDay, from 1 to 31, or monthlyPayment 0."
    case "target_missing":
      return "A placement in ACTIONS, OR or CRYPTO needs a target (target_missing): send targetShare, a whole number from 1 to 100, in the same call as that category."
    case "target_not_allowed":
      return "A placement in EPARGNE or RETRAITE has no target (target_not_allowed): send targetShare null, in the same call when changing the category."
    case "refused":
      return error.message
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "finances", key: "placement", noun: "placement" },
  "Call finances_search with its name to check whether it was created before retrying.",
)

export const placementEntity = defineEntity({
  entity: "placement",
  docs: {
    search: "a placement by its name or its institution",
    fetch:
      "For a placement: name, company (its institution), category, vehicle, monthlyPayment, paymentDay, nextPaymentOn (null when no payment is running), targetShare, status, notes, its statements from the latest and years: for each year that has a statement, value (that of its last statement), paidIn and gain. A null gain is unknown, not zero.",
    queryRow:
      "for a placement (filters category, status) its id and the same fields as finances_fetch, without notes, statements and years",
    querySort: "Placements are sorted by name: asc (default) or desc.",
    create:
      "For a placement: name, companyId, category and vehicle are required, targetShare too for ACTIONS, OR and CRYPTO, paymentDay too with a monthlyPayment above 0. monthlyPayment defaults to 0 and status to EN_COURS. It is created without statement: record its value as a placement-statement.",
    update:
      "For a placement: the same rules as at creation apply, checked against its stored values. Another category may require targetShare, or require it to be null.",
    delete:
      "A placement is named by its name: its statements go with it. A placement with a statement that carries a report is refused to an agent.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const placements = await findAdminPlacements()
    return placements
      .filter(({ name, company }) => matchesSearch(needle, name, company.name))
      .map(({ id, name, company, category, vehicle }) => ({
        entity: "placement" as const,
        id,
        label: name,
        hint: joinHint(company.name, category, vehicle),
      }))
  },
  async fetch(id) {
    const placement = await findAdminPlacement(placementIdSchema.parse(id))
    return placement && placementView(placement, zonedToday(new Date()))
  },
  labelOf: (id) => findPlacementLabel(placementIdSchema.parse(id)),
  querySchema,
  async query({ filters = {}, order, limit, offset }) {
    const today = zonedToday(new Date())
    const placements = (await findAdminPlacements()).filter(
      ({ category, status }) =>
        (filters.category === undefined || category === filters.category) &&
        (filters.status === undefined || status === filters.status),
    )
    return pageOf(placements, { order, limit, offset }, (placement) =>
      placementSummaryView(placement, today),
    )
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { monthlyPayment, ...input } = data
    return writeRecord({
      run: () => createPlacement({ ...input, monthlyPaymentCents: monthlyPayment }),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: placementErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { monthlyPayment, ...patch } = fields
    return writeRecord({
      run: () =>
        mergedUpdate({
          read: () => findAdminPlacement(id),
          merge: (current) => ({
            ...storedInput(current),
            ...patch,
            monthlyPaymentCents: monthlyPayment ?? current.monthlyPaymentCents,
          }),
          write: (input, version) => updatePlacement(id, input, version),
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: placementErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "finances",
      entity: "placement",
      id,
      label,
      current: async () => {
        const placement = await findAdminPlacement(id)
        return (
          placement && {
            ...placement,
            label: placement.name,
            refusal: placementDeleteRefusal(placement),
          }
        )
      },
      run: ({ version }) => deletePlacement(id, version),
      ctx,
      texts: WRITES.delete,
      errorMessage: () => STALE_MESSAGE,
      invalidate: revalidateAdminPages,
      // Relevés lus avant la suppression : la cascade les emporte sans les rendre.
      cascade: (_, { statements }) =>
        presentCascade([
          { entity: "placement-statement", ids: statements.map((statement) => statement.id) },
        ]),
    }),
})
