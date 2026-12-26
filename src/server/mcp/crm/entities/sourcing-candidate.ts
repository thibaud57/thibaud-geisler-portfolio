import "server-only"
import { z } from "zod"

import {
  CandidateFamily,
  CandidateRelevance,
  CandidateStatus,
  Zone,
} from "@/generated/prisma/browser"
import type { Prisma, SignalType } from "@/generated/prisma/client"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import {
  CANDIDATE_CONTACT_MAX_LENGTH,
  CANDIDATE_RETENTION_MONTHS,
  CANDIDATE_TITLE_MAX_LENGTH,
  candidateFreshness,
} from "@/lib/crm/sourcing-candidates"
import { COMPANY_SIGNAL_TYPES } from "@/lib/crm/signals"
import { sourcingCandidateIdSchema } from "@/lib/ids"
import { COMPANY_NAME_MAX_LENGTH, isValidWebsiteUrl } from "@/lib/schemas/company"
import { SIGNAL_CONTENT_MAX_LENGTH, SIGNAL_SOURCE_URL_MAX_LENGTH } from "@/lib/schemas/signal"
import {
  createSourcingCandidate,
  revalidateCandidateLists,
  triageSourcingCandidate,
  type CandidateCreateError,
  type CandidateTriageError,
  type TriagedStatus,
} from "@/server/crm/sourcing-candidates"
import { dateColumnDay, withDays } from "@/server/mcp/day-fields"
import { defineEntity, joinHint } from "@/server/mcp/entity-definition"
import { idOrderBy, pageQueryShape, type SortOrder } from "@/server/mcp/query-page"
import { byId, notFoundMessage, writeRecord, writeTexts } from "@/server/mcp/results"
import { updateSchemaWithoutDetailsOf } from "@/server/mcp/update-input"
import {
  findSourcingCandidateById,
  findSourcingCandidateSearchRows,
  findSourcingCandidatesPage,
} from "@/server/queries/sourcing-candidates"

const entityField = z
  .literal("sourcing-candidate")
  .describe('Type of CRM record: always "sourcing-candidate" here.')

const requiredText = (max: number, description: string) =>
  z.string().trim().min(1).max(max).describe(`${description} At most ${max} characters.`)

const optionalContact = (description: string) =>
  z
    .string()
    .trim()
    .min(1, "Pass null when unknown.")
    .max(CANDIDATE_CONTACT_MAX_LENGTH)
    .nullable()
    .default(null)
    .describe(
      `${description} At most ${CANDIDATE_CONTACT_MAX_LENGTH} characters, null when unknown.`,
    )

// Les `.describe()` arrivent au modèle.
const createDataSchema = z
  .strictObject({
    companyName: requiredText(COMPANY_NAME_MAX_LENGTH, "Name of the company."),
    title: requiredText(CANDIDATE_TITLE_MAX_LENGTH, "Title of the opening."),
    family: z
      .enum(CandidateFamily)
      .describe(
        "OFFRE_MISSION for a mission or a job offer, SIGNAL_ENTREPRISE for a signal about a company.",
      ),
    signalType: z
      .enum(COMPANY_SIGNAL_TYPES)
      .describe(`Type of the signal, a company one: ${COMPANY_SIGNAL_TYPES.join(", ")}.`),
    occurredOn: dateColumnDay({
      example: "2026-10-27",
      description:
        "Day of the signal, YYYY-MM-DD: the day when the source gives it, the 1st of the month otherwise.",
    }),
    relevance: z
      .enum(CandidateRelevance)
      .describe(`Relevance for the owner: ${Object.values(CandidateRelevance).join(", ")}.`),
    zone: z
      .enum(Zone)
      .nullable()
      .default(null)
      .describe(
        `Geographic zone of the opening: ${Object.values(Zone).join(", ")}. null when unknown.`,
      ),
    contactName: optionalContact("Name of the contact found for the opening."),
    contactJobTitle: optionalContact("Job title of that contact."),
    matchReason: requiredText(SIGNAL_CONTENT_MAX_LENGTH, "Why this opening matches the owner."),
    // Le domaine compare l'adresse telle quelle : sans rognage, une variante d'espaces contournerait l'unicité de la source.
    sourceUrl: z
      .string()
      .trim()
      .min(1)
      .max(SIGNAL_SOURCE_URL_MAX_LENGTH)
      .refine(isValidWebsiteUrl, "Expected a web address starting with http:// or https://.")
      .describe(
        `Link to the source, unique among the candidates, at most ${SIGNAL_SOURCE_URL_MAX_LENGTH} characters.`,
      ),
  })
  .describe(
    "Fields of the sourcing candidate to create. Required: companyName, title, family, signalType, occurredOn, relevance, matchReason and sourceUrl. The status always starts at A_TRIER.",
  )

const updateFieldsSchema = z
  .strictObject({
    status: z
      .enum(["GARDE", "ECARTE"])
      .describe("Triage of the candidate: GARDE to keep it, ECARTE to discard it."),
  })
  .describe("Fields to change: only status, once. The triage clears the contact.")

const candidateFilterSchema = z
  .strictObject({
    status: z.enum(CandidateStatus).optional().describe("Only this status."),
    family: z.enum(CandidateFamily).optional().describe("Only this family."),
    relevance: z.enum(CandidateRelevance).optional().describe("Only this relevance."),
    zone: z.enum(Zone).optional().describe("Only this zone."),
    signalType: z.enum(COMPANY_SIGNAL_TYPES).optional().describe("Only this signal type."),
  })
  .describe("Filters, combined with AND.")

// Le dernier repéré d'abord : c'est le candidat à trier en premier.
const querySchema = z.strictObject({
  entity: entityField,
  filters: candidateFilterSchema.optional(),
  ...pageQueryShape,
  sort: pageQueryShape.sort
    .unwrap()
    .default("createdAt")
    .describe("Sort key. Defaults to createdAt: the latest spotted first."),
  order: pageQueryShape.order
    .unwrap()
    .default("desc")
    .describe("Sort direction. Defaults to desc: the latest spotted first."),
})

const createSchema = z.strictObject({ entity: entityField, data: createDataSchema })

const updateSchema = updateSchemaWithoutDetailsOf(
  entityField,
  sourcingCandidateIdSchema.describe(
    "Id of the sourcing candidate to triage. Get it from crm_search first.",
  ),
  updateFieldsSchema,
)

type QueryInput = z.output<typeof querySchema>

const toWhere = (filters: QueryInput["filters"]): Prisma.SourcingCandidateWhereInput => ({
  status: filters?.status,
  family: filters?.family,
  relevance: filters?.relevance,
  zone: filters?.zone,
  signalType: filters?.signalType,
})

// Un candidat se nomme par sa société : « name » range par société.
const nameOrder = (order: SortOrder): Prisma.SourcingCandidateOrderByWithRelationInput[] => [
  { companyName: order },
]

// La fraîcheur se lit sur le jour de la base, avant sa conversion en chaîne.
const present = <T extends { signalType: SignalType; occurredOn: Date }>(row: T, now: Date) => ({
  ...withDays(row, ["occurredOn"]),
  freshness: candidateFreshness(row, now),
})

// Le schéma exige `fields` : sans lui, la validation a été contournée.
function triagedStatusOf(fields: { status: TriagedStatus } | undefined): TriagedStatus {
  if (fields === undefined) throw new Error("A triage needs fields.status")
  return fields.status
}

function candidateWriteErrorMessage(error: CandidateCreateError | CandidateTriageError): string {
  switch (error.code) {
    case "already_seen":
      return `This source is already recorded as a sourcing candidate (id ${error.id}, status ${error.status}): do not create it again${error.status === "ECARTE" ? ", it was discarded and must not be proposed again" : ""}.`
    case "stale_signal":
      return "This signal is already outdated for its type (freshness PERIME): a dead opportunity is not recorded as a sourcing candidate. Do not create it."
    case "already_triaged":
      return `This sourcing candidate is already triaged (status ${error.status}): only a kept candidate can still be discarded.`
    case "not_found":
      return notFoundMessage("crm", "sourcing candidate")
    default:
      return assertNever(error)
  }
}

const WRITES = writeTexts(
  { prefix: "crm", key: "sourcing_candidate", noun: "sourcing candidate" },
  "Call crm_search with the company name to check whether it was created before retrying.",
)

export const sourcingCandidateEntity = defineEntity({
  entity: "sourcing-candidate",
  docs: {
    search: "the title and status for a sourcing candidate (found by its company or its title)",
    fetch:
      "For a sourcing candidate: its fields and its freshness (RECENT, A_CONFIRMER, PERIME or null), derived from signalType and occurredOn; occurredOn is a YYYY-MM-DD day, createdAt the day it was spotted.",
    queryRow:
      "for a sourcing candidate its company name, title, family, signal type, day occurredOn, relevance, zone, contact, match reason, source link, status and freshness",
    querySort:
      "A sourcing candidate sorts by createdAt desc by default, the latest spotted first; sort name orders by company name.",
    create:
      "For a sourcing candidate, companyName, title, family, signalType (a company signal type), occurredOn, relevance, matchReason and sourceUrl are required; a source already recorded is refused with the status of its candidate, a signal already outdated for its type (freshness PERIME) is refused, and the status always starts at A_TRIER.",
    update: `For a sourcing candidate, only status changes, to GARDE or ECARTE, once: the triage clears its contact. A candidate is kept ${CANDIDATE_RETENTION_MONTHS} months after it was spotted.`,
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const candidates = await findSourcingCandidateSearchRows(new Date())
    return candidates
      .filter(({ companyName, title }) => matchesSearch(needle, companyName, title))
      .map(({ id, companyName, title, status }) => ({
        entity: "sourcing-candidate" as const,
        id,
        label: companyName,
        hint: joinHint(title, status),
      }))
  },
  async fetch(id) {
    const now = new Date()
    const candidate = await findSourcingCandidateById(id, now)
    return candidate && present(candidate, now)
  },
  async labelOf(id) {
    const candidate = await findSourcingCandidateById(id, new Date())
    return candidate && { label: candidate.companyName }
  },
  querySchema,
  async query({ filters, sort, order, limit, offset }) {
    const now = new Date()
    const { rows, total } = await findSourcingCandidatesPage(
      {
        where: toWhere(filters),
        orderBy: idOrderBy(sort, order, nameOrder),
        take: limit,
        skip: offset,
      },
      now,
    )
    return { rows: rows.map((row) => present(row, now)), total }
  },
  createSchema,
  create: ({ data }, ctx) =>
    writeRecord({
      run: () => createSourcingCandidate(data, new Date()),
      ctx,
      texts: WRITES.create,
      logContext: {},
      errorMessage: candidateWriteErrorMessage,
      invalidate: revalidateCandidateLists,
      ...byId,
    }),
  updateSchema,
  update: (input, ctx) =>
    writeRecord({
      run: () => triageSourcingCandidate(input.id, triagedStatusOf(input.fields), new Date()),
      ctx,
      texts: WRITES.update,
      logContext: { id: input.id },
      errorMessage: candidateWriteErrorMessage,
      invalidate: revalidateCandidateLists,
      ...byId,
    }),
})
