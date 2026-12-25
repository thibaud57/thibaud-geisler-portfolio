import "server-only"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { z } from "zod"

import { VatDeclarationKind } from "@/generated/prisma/browser"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import type { DeclarationRow } from "@/lib/comptabilite/declaration-views"
import {
  DECLARATION_ROW_STATUS_LABELS,
  DECLARATION_STATUS_LABELS,
  type DeclarationStatus,
} from "@/lib/comptabilite/declarations"
import { keysOf } from "@/lib/keys-of"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import type { DeclarationWriteError } from "@/server/comptabilite/declarations"
import { notes } from "@/server/mcp/crm/fields"
import { dateColumnDay } from "@/server/mcp/day-fields"
import {
  fileCascade,
  joinHint,
  type SearchHit,
  type WriteContext,
} from "@/server/mcp/entity-definition"
import { deleteRecord, toolError, writeRecord, type WriteTexts } from "@/server/mcp/results"
import type { MissionFileError } from "@/server/missions/storage"
import { fail, type DomainResult, type NotFound } from "@/server/result"

import { declarationDeleteRefusal, UNDEBIT_REFUSAL } from "./delete-refusals"
import type { ListedPeriod } from "./views"

// Ce que les deux déclarations partagent : une période déduite, désignée par sa clé, avec ou sans fiche.

export type DeclarationEntity = "urssaf-declaration" | "vat-declaration"

export const PERIOD_KEY_FORMATS = {
  "urssaf-declaration": 'urssaf:YYYY-MM (e.g. "urssaf:2027-02")',
  "vat-declaration": `vat:<KIND>:YYYY-MM-DD, KIND being one of ${Object.values(VatDeclarationKind).join(", ")} and the day the first of the period (e.g. "vat:CA3_MENSUELLE:2027-02-01")`,
} as const satisfies Record<DeclarationEntity, string>

// `id` est un champ racine, sans `transform` (input-schema.md) : le schéma refuse la clé illisible, `parse` la rend ensuite typée.
export function periodKeyOf<P>(entity: DeclarationEntity, periodOf: (key: string) => P | null) {
  const message = `Not a period key: send ${PERIOD_KEY_FORMATS[entity]}. Read the keys with comptabilite_query (entity ${entity}).`
  return {
    schema: z
      .string()
      .trim()
      .refine((key) => periodOf(key) !== null, { error: message }),
    parse(key: string): P {
      const period = periodOf(key)
      if (period === null) throw new Error(message)
      return period
    },
  }
}

export const trackingDay = (description: string) =>
  dateColumnDay({ example: "2027-03-05", description }).nullable()

// Les `.describe()` arrivent au modèle.
export const trackingShape = {
  declaredOn: trackingDay(
    "Day the declaration was filed, YYYY-MM-DD: it marks the period declared and freezes its amounts. On a VAT return it also attaches the purchases it counts. null: not declared, which releases them.",
  ),
  debitedOn: trackingDay(
    "Day the amount was debited, YYYY-MM-DD, not before declaredOn. null: not debited. On a debited (PRELEVEE) declaration an agent can change the day but not clear it.",
  ),
  notes: notes(),
} as const

export const periodFilterShape = {
  status: z
    .enum(keysOf(DECLARATION_STATUS_LABELS))
    .optional()
    .describe(
      "A_DECLARER (not declared yet, overdue or not), DECLAREE (declared, not debited yet) or PRELEVEE (debited).",
    ),
  year: z.number().int().optional().describe("Year of the first day of the period."),
} as const

export const matchesPeriod =
  <Y>(
    { status, year }: { status?: DeclarationStatus; year?: number },
    yearOf: (period: Y) => number,
  ) =>
  (period: Y & { readonly status: DeclarationStatus }): boolean =>
    (status === undefined || period.status === status) &&
    (year === undefined || yearOf(period) === year)

export const PERIOD_SORT_DOC =
  "Declaration periods are sorted by their first day: asc (default) from the oldest."

export function periodHits<E extends DeclarationEntity, P extends ListedPeriod<DeclarationRow>>(
  entity: E,
  periods: readonly P[],
  query: string,
  typeOf: (period: P) => string,
): SearchHit<E>[] {
  const needle = normalizeForSearch(query)
  return periods
    .map((period) => ({
      entity,
      id: period.id,
      label: period.label,
      hint: joinHint(typeOf(period), DECLARATION_ROW_STATUS_LABELS[period.rowStatus]),
    }))
    .filter(({ label, hint }) => matchesSearch(needle, label, hint))
}

export const CREATE_DOC =
  "A URSSAF or VAT declaration is never created here: call comptabilite_update with the key of its period, which creates its record."

const CREATE_REFUSAL =
  "A declaration is not created with this tool, and nothing was written: call comptabilite_update with the same entity and the key of its period as id, which creates its record."

// `defineEntity` exige un create : tout `data` passe, pour que l'agent reçoive la consigne et non une erreur de schéma.
export const periodCreation = <E extends z.ZodLiteral<DeclarationEntity>>(entity: E) => ({
  createSchema: z.strictObject({
    entity,
    data: z.looseObject({}).describe("Not used: a declaration is never created with this tool."),
  }),
  create: () => Promise.resolve(toolError(CREATE_REFUSAL)),
})

function declarationErrorMessage(
  error: DeclarationWriteError | MissionFileError,
  periodNotFound: string,
): string {
  switch (error.code) {
    case "period_not_found":
      return periodNotFound
    case "debit_without_declaration":
      return "debitedOn needs a declaredOn, on or before it (debit_without_declaration). The stored values count: send declaredOn with it, or debitedOn null."
    case "deposit_required":
      return "An instalment (ACOMPTE_3514) is its amount (deposit_required): send deposit in euros, not null."
    case "deposit_not_allowed":
      return "Only an instalment (ACOMPTE_3514) has a deposit (deposit_not_allowed): leave it out on a CA3 or a CA12."
    case "deductible_not_allowed":
      return "An instalment (ACOMPTE_3514) has no deductible VAT (deductible_not_allowed): leave otherDeductible out and send deposit."
    case "stale":
      return "The declaration changed in the meantime. Call comptabilite_fetch to read it, then call the tool again."
    // La modification n'envoie aucun fichier (`_upload` s'en charge) : ces codes ne sortent pas d'ici.
    case "file_type_not_allowed":
    case "file_empty":
    case "file_too_large":
    case "file_type_mismatch":
      return `The file was refused (${error.code}).`
    default:
      return assertNever(error)
  }
}

// `debit_kept` : refus propre aux agents, que le domaine n'a pas.
type PeriodWriteError = DeclarationWriteError | MissionFileError | { code: "debit_kept" }

// L'agent ne connaît que la clé : c'est elle qui revient, jamais l'uuid de la fiche.
export const writePeriod = ({
  id,
  debitedOn,
  find,
  run,
  ctx,
  texts,
  periodNotFound,
}: {
  id: string
  // Tel que le patch l'envoie : `null` efface, absent ne change rien.
  debitedOn: Date | null | undefined
  find: (id: string) => Promise<ListedPeriod<DeclarationRow> | null>
  run: () => Promise<DomainResult<unknown, DeclarationWriteError | MissionFileError>>
  ctx: WriteContext
  texts: WriteTexts
  periodNotFound: string
}): Promise<CallToolResult> =>
  writeRecord({
    run: async (): Promise<DomainResult<unknown, PeriodWriteError>> =>
      debitedOn === null && (await find(id))?.status === "PRELEVEE"
        ? fail({ code: "debit_kept" })
        : run(),
    ctx,
    texts,
    logContext: { id },
    errorMessage: (error) =>
      error.code === "debit_kept"
        ? UNDEBIT_REFUSAL
        : declarationErrorMessage(error, periodNotFound),
    invalidate: revalidateAdminPages,
    logged: () => ({ id }),
    rendered: () => ({ id }),
  })

export const clearPeriod = ({
  entity,
  id,
  label,
  find,
  run,
  ctx,
  texts,
}: {
  entity: DeclarationEntity
  id: string
  label: string
  find: (id: string) => Promise<ListedPeriod<DeclarationRow> | null>
  run: () => Promise<DomainResult<{ removedFile: string | null }, NotFound>>
  ctx: WriteContext
  texts: WriteTexts
}): Promise<CallToolResult> =>
  deleteRecord({
    prefix: "comptabilite",
    entity,
    id,
    label,
    current: async () => {
      const period = await find(id)
      return (
        period && {
          label: period.label,
          refusal:
            period.record === null
              ? `The period "${period.label}" has no record, so there is nothing to delete. It stays listed as long as the payments or the regime give it.`
              : declarationDeleteRefusal(period),
        }
      )
    },
    run,
    ctx,
    texts,
    invalidate: revalidateAdminPages,
    cascade: ({ removedFile }) => fileCascade(removedFile === null ? [] : [removedFile]),
  })
