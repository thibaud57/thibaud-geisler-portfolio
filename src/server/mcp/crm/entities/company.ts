import "server-only"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import {
  CompanySector,
  CompanySize,
  CompanyType,
  LegalForm,
  RelationStatus,
  Zone,
} from "@/generated/prisma/browser"
import type { Prisma } from "@/generated/prisma/client"
import { ADMIN_ASSETS_PATH } from "@/lib/admin/routes"
import { matchesSearch, normalizeForSearch } from "@/lib/admin/search"
import { assertNever } from "@/lib/assert-never"
import { COMPANY_LOGO_FOLDER, isCompanyLogoKey } from "@/lib/asset-keys"
import { COMPANY_RELATION_DISPLAY_STATUSES } from "@/lib/crm/company-relation-status"
import { COMPANY_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import { personDisplayName } from "@/lib/crm/persons"
import { CAPITAL_CURRENCIES, REGISTERED_OFFICE_COUNTRIES } from "@/lib/crm/legal-entities"
import { sortZones } from "@/lib/crm/zones"
import { companyIdSchema } from "@/lib/ids"
import {
  COMPANY_NAME_MAX_LENGTH,
  COMPANY_SLUG_MAX_LENGTH,
  websiteUrlSchema,
} from "@/lib/schemas/company"
import type { CompanyInput } from "@/lib/schemas/company"
import {
  CAPITAL_AMOUNT_MAX,
  LEGAL_ENTITY_NAME_MAX_LENGTH,
  SIRET_PATTERN,
  VAT_NUMBER_PATTERN,
} from "@/lib/schemas/legal-entity"
import { SLUG_PATTERN } from "@/lib/schemas/slug"
import {
  AGENT_WRITE,
  createCompany,
  deleteCompany,
  invalidateCompanyCaches,
  updateCompany,
  type CompanyDeleteError,
  type CompanyDeleted,
  type CompanyLogoError,
  type CompanyPatch,
  type CompanyWriteError,
  type OwnerLegalEntityError,
} from "@/server/crm/companies"
import { withDays } from "@/server/mcp/day-fields"
import { deleteSchemaOf } from "@/server/mcp/delete-input"
import { defineEntity, fileCascade, presentCascade } from "@/server/mcp/entity-definition"
import { pageQueryShape } from "@/server/mcp/query-page"
import {
  byId,
  deleteRecord,
  notFoundMessage,
  revalidateTagMax,
  toolError,
  writeRecord,
  writeTexts,
} from "@/server/mcp/results"
import { updateSchemaOf } from "@/server/mcp/update-input"
import type { Refusable } from "@/server/result"
import {
  findCompaniesPage,
  findCompanyDeletionFacts,
  findCompanyNames,
  findCompanyWithLinks,
} from "@/server/queries/companies"

import { companyLinksRefusal, companyRefusal, OWNER_COMPANY_REFUSAL } from "../delete-refusals"
import { withMonth, withSignalFacts, ZONED_DAY } from "../day-fields"
import { details, detailsErrorMessage, notes } from "../fields"
import { rolesOf } from "../person-ref"

const entityField = z.literal("company").describe('Type of CRM record: always "company" here.')

const nullableText = (description: string) =>
  z.string().trim().min(1).nullable().optional().describe(description)

// Même forme que `legalEntity` dans crm_fetch, hors régime et date de TVA (propres au Publisher, écrits dans l'admin).
const legalEntitySchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(1)
      .max(LEGAL_ENTITY_NAME_MAX_LENGTH)
      .describe(`Legal name, at most ${LEGAL_ENTITY_NAME_MAX_LENGTH} characters. Required.`),
    address: z
      .strictObject({
        street: z.string().trim().min(1).describe("Street line of the registered office."),
        postalCode: z.string().trim().min(1).describe("Postal code."),
        city: z.string().trim().min(1).describe("City."),
        country: z
          .enum(REGISTERED_OFFICE_COUNTRIES)
          .describe(
            `Country code of the registered office: ${REGISTERED_OFFICE_COUNTRIES.join(", ")}.`,
          ),
      })
      .describe(
        "Registered office, written whole: street, postalCode, city and country. Required.",
      ),
    legalForm: z
      .enum(LegalForm)
      .nullable()
      .optional()
      .describe("Legal form (e.g. SAS, SARL, SA_LU). null clears it, left out stays unchanged."),
    siret: z
      .string()
      .regex(SIRET_PATTERN, "The SIRET is 14 digits, without spaces.")
      .nullable()
      .optional()
      .describe("SIRET, 14 digits without spaces. null clears it, left out stays unchanged."),
    vatNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        VAT_NUMBER_PATTERN,
        "The VAT number is two letters followed by 8 to 12 letters or digits, without spaces.",
      )
      .nullable()
      .optional()
      .describe(
        "Intra-community VAT number: two letters then 8 to 12 letters or digits, without spaces. null clears it, left out stays unchanged.",
      ),
    rcsCity: nullableText("RCS registration city. null clears it, left out stays unchanged."),
    rcsNumber: nullableText(
      "RCS number. Ignored when the registered office is in France. null clears it, left out stays unchanged.",
    ),
    phone: nullableText("Phone number. null clears it, left out stays unchanged."),
    capitalAmount: z
      .number()
      .int()
      .min(0)
      .max(CAPITAL_AMOUNT_MAX)
      .nullable()
      .optional()
      .describe(
        `Share capital as a whole number, at most ${CAPITAL_AMOUNT_MAX}. null clears it, left out stays unchanged.`,
      ),
    capitalCurrency: z
      .enum(CAPITAL_CURRENCIES)
      .nullable()
      .optional()
      .describe(
        `Currency of the capital (${CAPITAL_CURRENCIES.join(", ")}; EUR when capitalAmount is sent alone). Only with capitalAmount.`,
      ),
  })
  .refine((legal) => legal.capitalCurrency == null || legal.capitalAmount != null, {
    path: ["capitalAmount"],
    error:
      "capitalAmount is required when capitalCurrency is sent: the currency alone is not written.",
  })
  .describe(
    "Legal entity of the company, written whole: name and the full address are required at every write. Another field left out stays unchanged, null clears it. Not for the company of type MA_SOCIETE.",
  )

type LegalEntityInput = z.output<typeof legalEntitySchema>

// Les clés `legalEntity*` sont celles de CompanyInput, que le domaine écrit déjà ; `legalForm` y devient `legalEntityStatusKey`.
function toLegalEntityFields(legal: LegalEntityInput | undefined): Partial<CompanyInput> {
  return legal === undefined
    ? {}
    : {
        legalEntityName: legal.name,
        legalEntityStreet: legal.address.street,
        legalEntityPostalCode: legal.address.postalCode,
        legalEntityCity: legal.address.city,
        legalEntityCountry: legal.address.country,
        legalEntityStatusKey: legal.legalForm,
        legalEntitySiret: legal.siret,
        legalEntityVatNumber: legal.vatNumber,
        legalEntityRcsCity: legal.rcsCity,
        legalEntityRcsNumber: legal.rcsNumber,
        legalEntityPhone: legal.phone,
        legalEntityCapitalAmount: legal.capitalAmount,
        legalEntityCapitalCurrency: legal.capitalCurrency,
      }
}

// Les `.describe()` arrivent au modèle.
const fieldShape = {
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .max(COMPANY_SLUG_MAX_LENGTH)
    .regex(
      SLUG_PATTERN,
      'The slug may only hold lowercase letters, digits and hyphens (e.g. "acme-corp").',
    )
    .describe(
      `Unique URL identifier, at most ${COMPANY_SLUG_MAX_LENGTH} characters: lowercase letters, digits and single hyphens (e.g. "acme-corp"). Trimmed and lowercased like in the admin.`,
    ),
  name: z
    .string()
    .trim()
    .min(1)
    .max(COMPANY_NAME_MAX_LENGTH)
    .describe(`Display name, at most ${COMPANY_NAME_MAX_LENGTH} characters.`),
  sectors: z.array(z.enum(CompanySector)).describe("Business sectors of the company."),
  size: z
    .enum(CompanySize)
    .nullable()
    .describe("Legal size category (TPE, PME, ETI, GROUPE). null clears it."),
  websiteUrl: websiteUrlSchema
    .nullable()
    .describe("Website, an http or https URL. null clears it."),
  logoFilename: z
    .string()
    .trim()
    .refine(isCompanyLogoKey, `The logo key must start with "${COMPANY_LOGO_FOLDER}/".`)
    .nullable()
    .describe(
      `Storage key of the logo, under "${COMPANY_LOGO_FOLDER}/". Call crm_fetch_company_logo to fetch it from the website instead of writing it. null clears it.`,
    ),
  types: z
    .array(z.enum(CompanyType))
    .min(1, "Give at least one type.")
    .describe("Relationship types (e.g. CLIENT_FINAL, ESN_RECRUTEMENT). At least one."),
  relationStatus: z
    .enum(RelationStatus)
    .describe(
      "Status of the relationship: ACTIVE or ARCHIVEE. DORMANTE is derived from 12 months without interaction and only read.",
    ),
  zones: z
    .array(z.enum(Zone))
    // overwrite plutôt que transform : le schéma reste représentable en JSON Schema
    .overwrite((zones) => sortZones(zones))
    .describe("Geographic zones of the company."),
  notes: notes(),
  details,
  legalEntity: legalEntitySchema,
} as const

const createDataSchema = z
  .strictObject({
    slug: fieldShape.slug,
    name: fieldShape.name,
    sectors: fieldShape.sectors.default([]),
    size: fieldShape.size.default(null),
    websiteUrl: fieldShape.websiteUrl.default(null),
    logoFilename: fieldShape.logoFilename.default(null),
    types: fieldShape.types,
    relationStatus: fieldShape.relationStatus.optional(),
    zones: fieldShape.zones.optional(),
    notes: fieldShape.notes.optional(),
    details: fieldShape.details
      .optional()
      .describe(
        "Whole Details text in markdown. Omit it to get the standard section template (À propos, Chiffres clés, ...). null creates the company without Details.",
      ),
    legalEntity: fieldShape.legalEntity.optional(),
  })
  .describe("Fields of the company to create. Required: slug, name and types.")

const updateFieldsSchema = z
  .strictObject(fieldShape)
  .partial()
  .describe("Fields to change. A field left out stays unchanged, null clears an optional field.")

const companyFilterSchema = z
  .strictObject({
    relationStatus: z
      .enum(COMPANY_RELATION_DISPLAY_STATUSES)
      .optional()
      .describe(
        "Only this displayed relationship status (ACTIVE, DORMANTE or ARCHIVEE). DORMANTE means 12 months without interaction.",
      ),
    types: z
      .array(z.enum(CompanyType))
      .min(1)
      .optional()
      .describe("Companies having at least one of these types."),
    zones: z
      .array(z.enum(Zone))
      .min(1)
      .optional()
      .describe("Companies having at least one of these zones."),
    sectors: z
      .array(z.enum(CompanySector))
      .min(1)
      .optional()
      .describe("Companies having at least one of these sectors."),
    size: z.enum(CompanySize).optional().describe("Only this size category."),
  })
  .describe("Filters, combined with AND. Each list matches any of its values.")

const querySchema = z.strictObject({
  entity: entityField,
  filters: companyFilterSchema.optional(),
  ...pageQueryShape,
})

const createSchema = z.strictObject({
  entity: entityField,
  data: createDataSchema,
})

const updateSchema = updateSchemaOf(
  entityField,
  companyIdSchema.describe("Id of the company to update. Get it from crm_search first."),
  updateFieldsSchema,
)

const deleteSchema = deleteSchemaOf(
  entityField,
  companyIdSchema.describe("Id of the company to delete. Get it from crm_search first."),
)

type UpdateInput = z.output<typeof updateSchema>

const INTERACTION_DAYS = ["lastInteractionAt"] as const

// `relationStatus` reste hors du where : le statut affiché se calcule en mémoire dans `findCompaniesPage`.
function toWhere(filters: z.output<typeof querySchema>["filters"]): Prisma.CompanyWhereInput {
  return {
    size: filters?.size,
    types: filters?.types ? { hasSome: filters.types } : undefined,
    zones: filters?.zones ? { hasSome: filters.zones } : undefined,
    sectors: filters?.sectors ? { hasSome: filters.sectors } : undefined,
  }
}

// Le superRefine du schéma a déjà refusé `details` avec une section : le type du patch d'une section l'exclut.
function withoutDetails({ details, ...rest }: NonNullable<UpdateInput["fields"]>) {
  return rest
}

// `update` refuse `legalEntity` avec une section : seul le patch de champs le porte.
function toPatch(input: UpdateInput): CompanyPatch {
  const { legalEntity, ...rest } = input.fields ?? {}
  return input.detailsSection
    ? { kind: "section", fields: withoutDetails(rest), detailsSection: input.detailsSection }
    : { kind: "fields", fields: { ...rest, ...toLegalEntityFields(legalEntity) } }
}

// Le slug reçu (déjà normalisé par le schéma) nomme la collision ; absent d'un patch, le message reste générique.
function companyWriteErrorMessage(
  error: CompanyWriteError | OwnerLegalEntityError,
  slug: string | undefined,
): string {
  switch (error.code) {
    case "slug_taken":
      return `${slug === undefined ? "This slug" : `The slug "${slug}"`} (trimmed and lowercased) is already used by another company. Choose another slug, or call crm_search to find the existing company.`
    case "siret_taken":
      return "This SIRET is already held by another legal entity."
    case "legal_entity_slug_taken":
      return "A legal entity already uses the slug of this company. Choose another slug."
    case "owner_legal_entity_locked":
      return "The owner's own company (type MA_SOCIETE, or whose legal entity is the site publisher) is protected: its legal entity and its MA_SOCIETE type are only edited in the admin. Send the update again without legalEntity, and keep MA_SOCIETE in types."
    case "not_found":
      return notFoundMessage("crm", "company")
    case "no_details":
    case "section_not_found":
      return detailsErrorMessage(error, "company")
    default:
      return assertNever(error)
  }
}

const WAYBACK_FIX =
  "set websiteUrl with crm_update to a capture of the site on the Wayback Machine (web.archive.org)"

export function companyLogoErrorMessage(error: CompanyLogoError): string {
  switch (error.code) {
    case "not_found":
      return "No company has this id. Call crm_search to find the right id, then call crm_fetch_company_logo again."
    case "no_website":
      return `This company has no websiteUrl, so there is no site to read a logo from. Fill websiteUrl with crm_update, or ${WAYBACK_FIX}, then call crm_fetch_company_logo again.`
    case "invalid_website":
      return "The websiteUrl of this company is not a usable http or https address. Correct it with crm_update, then call crm_fetch_company_logo again."
    case "site_unreachable":
      return `The website could not be reached. Check websiteUrl with crm_update, or ${WAYBACK_FIX}, then call crm_fetch_company_logo again.`
    case "site_too_slow":
      return `The website answered too slowly. Call crm_fetch_company_logo again later, or ${WAYBACK_FIX}.`
    case "address_blocked":
      return "The website address points to an internal or private network, which the logo fetch refuses. Set websiteUrl with crm_update to a public address, then call crm_fetch_company_logo again."
    case "icon_too_small":
      return `The icons declared by the website are too small to make a logo. Set websiteUrl with crm_update to a page that declares a larger icon, or ${WAYBACK_FIX}.`
    case "no_icon_found":
      return `No icon was found on the website. Set websiteUrl with crm_update to a page that declares an icon, or ${WAYBACK_FIX}.`
    default:
      return assertNever(error)
  }
}

export function refreshCompanyCaches(): void {
  invalidateCompanyCaches(revalidateTagMax)
}

// Un logo posé s'affiche dans l'écran des assets de l'admin et, sous le tag projects, sur les pages publiques.
export function refreshCompanyLogoCaches(): void {
  revalidatePath(ADMIN_ASSETS_PATH)
  refreshCompanyCaches()
}

function companyDeleteErrorMessage(error: Refusable<CompanyDeleteError>): string {
  switch (error.code) {
    case "company_is_owner":
      return OWNER_COMPANY_REFUSAL
    case "company_in_use":
      // Une contrainte hors des liens nommés laisse les listes vides : le message le dit sans inventer de cause.
      return (
        companyLinksRefusal({ persons: [], ...error }) ??
        "This company is still referenced by another record that no list names. Check its opportunities, projects and mission data in the admin, then call crm_delete again."
      )
    default:
      return assertNever(error)
  }
}

const companyCascade = ({ signalIds, jobRunIds, legalEntityId, removedFiles }: CompanyDeleted) =>
  presentCascade([
    { entity: "signal", ids: signalIds },
    { entity: "job-run", ids: jobRunIds },
    { entity: "legal-entity", ids: legalEntityId === null ? [] : [legalEntityId] },
    ...fileCascade(removedFiles),
  ])

const LEGAL_ENTITY_WITH_SECTION_MESSAGE =
  "fields.legalEntity and detailsSection cannot be sent in the same call. Call crm_update once with fields.legalEntity, then once with detailsSection."

const WRITES = writeTexts(
  { prefix: "crm", key: "company", noun: "company" },
  "Call crm_search with its slug to check whether it was created before retrying.",
)

export const companyEntity = defineEntity({
  entity: "company",
  docs: {
    search: "the slug for a company",
    fetch:
      "For a company: the legal entity, opportunities as intermediary and as client, signals with their freshness and attached persons (id, name, roles lead or contact).",
    create:
      "For a company, slug, name and types are required, and the Details get the standard section template unless you send your own. The optional legalEntity is written whole (name and address required).",
    update:
      "For a company, legalEntity is written whole (name and address required): another field left out stays unchanged, null clears it. It cannot be sent with detailsSection: make two calls.",
    delete:
      "A company is named by its name. It is refused, with the list of every cause at once, while persons are attached to it (crm_update their companyId), an opportunity has it as client or intermediary (crm_update clientId or intermediaryId) or a project has it as client (portfolio_update companyId), a mission phase has it as contractor (missions_update contractorId, or missions_delete), an invoice has it as contractor (deleted with comptabilite_delete or in the admin), a contract document belongs to it (removed in the admin only), a budget expense points to it, a loan has it as lender or borrower, a placement has it as institution or a bank account has it as bank (all four counted, not listed: in the admin, the owner detaches the expense, changes the lender of the loan or deletes it, changes the institution of the placement or deletes it, changes the bank of the account or deletes it); the company of the owner (type MA_SOCIETE) is never deleted. Its signals and job runs go with it, and so do its legal entity (unless it serves the legal pages) and its logo file when no other record uses it.",
  },
  async search(query) {
    const needle = normalizeForSearch(query)
    const companies = await findCompanyNames()
    return companies
      .filter((company) => matchesSearch(needle, company.name, company.slug))
      .map((company) => ({
        entity: "company" as const,
        id: company.id,
        label: company.name,
        hint: company.slug,
      }))
  },
  async fetch(id) {
    const now = new Date()
    const company = await findCompanyWithLinks(id, now)
    if (!company) return null

    const { persons, legalEntity, displayRelationStatus, ...record } = company
    return {
      ...withDays(
        { ...record, relationStatus: displayRelationStatus },
        INTERACTION_DAYS,
        ZONED_DAY,
      ),
      legalEntity: legalEntity && {
        ...legalEntity,
        publisher:
          legalEntity.publisher &&
          withDays(legalEntity.publisher, ["vatLiableSince", "vatRegimeSince"]),
      },
      opportunitiesAsIntermediary: record.opportunitiesAsIntermediary.map(withMonth),
      opportunitiesAsClient: record.opportunitiesAsClient.map(withMonth),
      signals: record.signals.map(withSignalFacts(now)),
      persons: persons.map((person) => ({
        id: person.id,
        name: personDisplayName(person),
        roles: rolesOf(person),
      })),
    }
  },
  async labelOf(id) {
    const facts = await findCompanyDeletionFacts(companyIdSchema.parse(id))
    return facts && { label: facts.label }
  },
  querySchema,
  async query({ filters, sort, order, limit, offset }) {
    const { rows, total } = await findCompaniesPage(
      {
        where: toWhere(filters),
        relationStatus: filters?.relationStatus,
        sort,
        order,
        offset,
        limit,
      },
      new Date(),
    )
    return { rows: rows.map((row) => withDays(row, INTERACTION_DAYS, ZONED_DAY)), total }
  },
  createSchema,
  create: ({ data: { legalEntity, ...data } }, ctx) =>
    writeRecord({
      run: () =>
        createCompany(
          {
            ...data,
            ...toLegalEntityFields(legalEntity),
            details: data.details === undefined ? COMPANY_DETAILS_TEMPLATE : data.details,
          },
          AGENT_WRITE,
        ),
      ctx,
      texts: WRITES.create,
      logContext: { slug: data.slug },
      errorMessage: (error) => companyWriteErrorMessage(error, data.slug),
      invalidate: refreshCompanyCaches,
      logged: ({ id, slug }) => ({ id, slug }),
      rendered: byId.rendered,
    }),
  updateSchema,
  update: async (input, ctx) =>
    input.detailsSection && input.fields?.legalEntity
      ? toolError(LEGAL_ENTITY_WITH_SECTION_MESSAGE)
      : writeRecord({
          run: () => updateCompany(input.id, toPatch(input), AGENT_WRITE),
          ctx,
          texts: WRITES.update,
          logContext: { id: input.id },
          errorMessage: (error) => companyWriteErrorMessage(error, input.fields?.slug),
          invalidate: refreshCompanyCaches,
          logged: ({ id, slug }) => ({ id, slug }),
          rendered: byId.rendered,
        }),
  deleteSchema,
  delete: ({ id, label }, ctx) =>
    deleteRecord({
      prefix: "crm",
      entity: "company",
      id,
      label,
      current: async () => {
        const facts = await findCompanyDeletionFacts(id)
        return facts && { label: facts.label, refusal: companyRefusal(facts) }
      },
      run: () => deleteCompany(id),
      ctx,
      texts: WRITES.delete,
      errorMessage: companyDeleteErrorMessage,
      invalidate: refreshCompanyLogoCaches,
      cascade: companyCascade,
    }),
})
