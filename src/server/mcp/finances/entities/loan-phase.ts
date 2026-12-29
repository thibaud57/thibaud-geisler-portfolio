import "server-only"
import { z } from "zod"

import { LoanPhaseNature } from "@/generated/prisma/browser"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { assertNever } from "@/lib/assert-never"
import { endsBeforeStart } from "@/lib/date-time"
import { loanIdSchema, loanPhaseIdSchema } from "@/lib/ids"
import type { LoanPhaseInput } from "@/lib/schemas/loan"
import { deleteLoanPhase, saveLoanPhase, type LoanPhaseError } from "@/server/finances/loans"
import { dateColumnDay } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity } from "@/server/mcp/entity-definition"
import { pageOf } from "@/server/mcp/paging"
import { pageQueryShape } from "@/server/mcp/query-page"
import { byId, deleteRecord, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import { findLoanPhaseRecord } from "@/server/queries/finance-records"
import { findAdminLoan } from "@/server/queries/finances"

import { loanRateField, unsignedEurosField } from "../fields"
import { childrenOf, loanPhaseLabel, loanPhaseView } from "../views"
import { checkedWrite, mergedUpdate, STALE_MESSAGE, type Refused } from "../write"

const entityField = z
  .literal("loan-phase")
  .describe('Type of finance record: always "loan-phase" here.')

const day = (description: string) => dateColumnDay({ example: "2027-04-05", description })

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  nature: z
    .enum(LoanPhaseNature)
    .describe(
      "AMORTISSEMENT (repayment), DIFFERE (deferral) or SUSPENSION. A SUSPENSION has no payment and no rate.",
    ),
  startsOn: day("First day of the phase, YYYY-MM-DD."),
  endsOn: day(
    "Last day of the phase, YYYY-MM-DD, not before startsOn. null: no end, for the last phase only.",
  ).nullable(),
  rate: loanRateField.describe(
    "Annual rate in percent with two decimals at most (3.45 for 3.45 %), not basis points. Required at creation, except for a SUSPENSION: leave it out.",
  ),
  payment: unsignedEurosField(
    "Monthly payment without insurance, in euros (980), not cents. Required at creation, except for a SUSPENSION: leave it out.",
  ),
  insurance: unsignedEurosField(
    "Monthly insurance in euros (25.5), not cents. It may stay due during a SUSPENSION.",
  ),
} as const

const createDataSchema = z
  .strictObject({
    loanId: loanIdSchema.describe("Id of the loan. Get it from finances_search."),
    ...fieldShape,
    // `prefault` : un `default` posé sur un codec disparaît du schéma que voit l'agent.
    endsOn: fieldShape.endsOn.prefault(null),
    rate: fieldShape.rate.optional(),
    payment: fieldShape.payment.optional(),
    insurance: fieldShape.insurance.prefault(0),
  })
  .describe(
    "Fields of the phase to create. Required: loanId, nature, startsOn, and rate and payment outside a SUSPENSION.",
  )

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears endsOn.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: z
    .strictObject({ loanId: loanIdSchema.describe("The loan whose phases to list. Required.") })
    .describe("Filters. loanId is required."),
  ...pageQueryShape,
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  loanPhaseIdSchema.describe("Id of the phase to update. Get it from finances_query."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  loanPhaseIdSchema.describe("Id of the phase to delete. Get it from finances_query."),
)

// Taux et mensualité absents tant que rien ne les donne : une suspension n'en porte pas.
type PhaseDraft = Omit<LoanPhaseInput, "rateBp" | "paymentCents"> & {
  readonly rateBp: number | undefined
  readonly paymentCents: number | undefined
}

const writtenPhase = ({ rateBp = 0, paymentCents = 0, ...phase }: PhaseDraft): LoanPhaseInput => ({
  ...phase,
  rateBp,
  paymentCents,
})

function phaseRefusal({ nature, startsOn, endsOn, rateBp, paymentCents }: PhaseDraft) {
  if (endsBeforeStart(startsOn, endsOn)) {
    return "endsOn cannot be before startsOn. Correct one of the two: on an update that sends only one, the stored value counts."
  }
  if (nature === "SUSPENSION") {
    return rateBp || paymentCents
      ? "A suspension carries no payment and no rate: leave payment and rate out. Only insurance may stay due."
      : null
  }
  return rateBp === undefined || paymentCents === undefined
    ? "rate and payment are required outside a SUSPENSION: send both."
    : null
}

// Une suspension, lue ou demandée, n'a pas de conditions à reprendre : ses zéros n'en sont pas.
function storedDraft(
  { nature, startsOn, endsOn, rateBp, paymentCents, insuranceCents }: LoanPhaseInput,
  requested: LoanPhaseInput["nature"] = nature,
): PhaseDraft {
  const suspended = nature === "SUSPENSION" || requested === "SUSPENSION"
  return {
    nature,
    startsOn,
    endsOn,
    insuranceCents,
    rateBp: suspended ? undefined : rateBp,
    paymentCents: suspended ? undefined : paymentCents,
  }
}

function phaseErrorMessage(error: LoanPhaseError | Refused): string {
  switch (error.code) {
    case "not_found":
      return notFoundMessage("finances", "loan or phase")
    case "stale":
      return STALE_MESSAGE
    case "phase_overlap":
      return "This phase overlaps another phase of the loan (phase_overlap). Read the phases with finances_fetch on the loan, then send days that do not overlap."
    case "open_phase_not_last":
      return "A phase without endsOn must be the last one of the loan (open_phase_not_last). Send an endsOn, or start it after every other phase."
    case "refused":
      return error.message
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "finances", key: "loan_phase", noun: "phase" },
  "Call finances_fetch on the loan to check whether the phase was created before retrying.",
)

export const loanPhaseEntity = defineEntity({
  entity: "loan-phase",
  docs: {
    fetch:
      "For a loan phase: label, loanId, nature, startsOn, endsOn, rate, payment and insurance.",
    queryRow: "for a loan phase (filter loanId, required) the same fields as finances_fetch",
    querySort: "The phases of a loan are sorted by start day: asc (default) from the oldest.",
    create:
      "For a loan phase: loanId, nature and startsOn are required, and rate and payment outside a SUSPENSION, insurance defaults to 0. A phase created inside another one splits it, the latter resuming after its endsOn with the same terms.",
    update:
      "For a loan phase: the same rules as at creation apply, checked against its stored values. Turned into a SUSPENSION it loses its payment and rate, and leaving a SUSPENSION requires both. Changing endsOn also moves the start of the phase that began the day after the former end, so that it still follows: do not move that one yourself.",
    delete: "A loan phase: label is the `label` of the row returned by finances_query.",
  },
  search: () => Promise.resolve([]),
  async fetch(id) {
    const phase = await findLoanPhaseRecord(loanPhaseIdSchema.parse(id))
    return phase && loanPhaseView(phase)
  },
  async labelOf(id) {
    const phase = await findLoanPhaseRecord(loanPhaseIdSchema.parse(id))
    return phase && { label: loanPhaseLabel(phase) }
  },
  querySchema,
  async query({ filters, order, limit, offset }) {
    const loan = await findAdminLoan(filters.loanId)
    const phases = loan ? childrenOf(loan, loan.phases) : []
    return pageOf(phases, { order, limit, offset }, loanPhaseView)
  },
  createSchema,
  create: ({ data }, ctx) => {
    const { loanId, rate, payment, insurance, ...input } = data
    return writeRecord({
      run: () =>
        checkedWrite(
          { ...input, rateBp: rate, paymentCents: payment, insuranceCents: insurance },
          phaseRefusal,
          (draft) => saveLoanPhase(loanId, null, writtenPhase(draft)),
        ),
      ctx,
      texts: WRITES.create,
      logContext: { loanId },
      errorMessage: phaseErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  updateSchema,
  update: ({ id, fields = {} }, ctx) => {
    const { rate, payment, insurance, ...patch } = fields
    return writeRecord({
      run: () =>
        mergedUpdate({
          read: () => findLoanPhaseRecord(id),
          merge: (current) => {
            const stored = storedDraft(current, patch.nature)
            return {
              loanId: current.parentId,
              draft: {
                ...stored,
                ...patch,
                rateBp: rate ?? stored.rateBp,
                paymentCents: payment ?? stored.paymentCents,
                insuranceCents: insurance ?? stored.insuranceCents,
              },
            }
          },
          check: ({ draft }) => phaseRefusal(draft),
          write: ({ loanId, draft }, version) =>
            saveLoanPhase(loanId, id, writtenPhase(draft), version),
        }),
      ctx,
      texts: WRITES.update,
      logContext: { id },
      errorMessage: phaseErrorMessage,
      invalidate: revalidateAdminPages,
      ...byId,
    })
  },
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "finances",
      entity: "loan-phase",
      id,
      label,
      current: async () => {
        const phase = await findLoanPhaseRecord(id)
        return phase && { ...phase, label: loanPhaseLabel(phase), refusal: null }
      },
      run: ({ parentId }) => deleteLoanPhase(parentId, id),
      ctx,
      texts: WRITES.delete,
      invalidate: revalidateAdminPages,
    }),
})
