import "server-only"

import type { CompanyType, LegalForm, Prisma } from "@/generated/prisma/client"
import { companyFields, isOwnerCompany } from "@/lib/crm/companies"
import { DEFAULT_CURRENCY, isFrenchCountry } from "@/lib/crm/legal-entities"
import { companyVersion, type StaleError } from "@/lib/crm/record-version"
import type { CompanyId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { CompanyInput } from "@/lib/schemas/company"
import { companyLogoRequestSchema } from "@/lib/schemas/company-logo"
import { isPrismaError, isRowGone, rowExists, violatedConstraint } from "@/lib/server-utils"
import {
  retrieveCompanyLogo,
  type CompanyIconFailure,
} from "@/server/company-logo/fetch-company-logo"

import {
  resolveDetailsSection,
  type DetailsSection,
  type DetailsSectionError,
} from "./details-section"
import { revalidatePersonLists } from "./person-guards"
import { fail, ok, type DomainResult } from "@/server/result"

export type LegalEntityKey = Extract<keyof CompanyInput, `legalEntity${string}`>

export type CompanyWriteData = CompanyInput

export type CompanyPatch =
  | { kind: "fields"; fields: Partial<CompanyInput> }
  | {
      kind: "section"
      fields: Partial<Omit<CompanyInput, "details" | LegalEntityKey>>
      detailsSection: DetailsSection
    }

export type CompanyCreateError =
  { code: "slug_taken" } | { code: "siret_taken" } | { code: "legal_entity_slug_taken" }

export type CompanyFieldsError = CompanyCreateError | { code: "not_found" }

export type CompanyWriteError = CompanyFieldsError | DetailsSectionError

// Option que seul l'outil MCP passe : le formulaire admin écrit l'entité légale de la société du propriétaire, qui est celle de l'éditeur du site.
export const AGENT_WRITE = { ownerLegalEntity: "locked" } as const

export interface OwnerLegalEntityError {
  code: "owner_legal_entity_locked"
}

const hasOwnerType = (types: readonly CompanyType[] | undefined): boolean =>
  types !== undefined && isOwnerCompany(types)

export interface CompanyJobFacts {
  /** La société du propriétaire : ses outils refusent l'entité légale, le job « Entité légale » aussi. */
  ownCompany: boolean
}

export async function findCompanyJobFacts(
  id: CompanyId,
  db: Prisma.TransactionClient = prisma,
): Promise<CompanyJobFacts | null> {
  const company = await db.company.findUnique({ where: { id }, select: { types: true } })
  return company === null ? null : { ownCompany: hasOwnerType(company.types) }
}

const SUMMARY_SELECT = { id: true, slug: true, name: true } as const

export type CompanySummary = Prisma.CompanyGetPayload<{ select: typeof SUMMARY_SELECT }>

export type CompanyLogoError =
  | { code: "not_found" }
  | { code: "no_website" }
  | { code: "invalid_website" }
  | { code: CompanyIconFailure["message"] }

type FieldsPatch = Extract<CompanyPatch, { kind: "fields" }>

// Tags lus par le site public : chaque adaptateur les invalide avec sa primitive (updateTag en action, revalidateTag en outil MCP).
const COMPANY_CACHE_TAGS = ["projects", "legal-entity"] as const

// L'entité légale de la société du propriétaire est celle de l'éditeur (pages légales) ; les listes de personnes, d'opportunités et d'entretiens affichent nom et logo de l'entreprise.
export function invalidateCompanyCaches(invalidateTag: (tag: string) => void): void {
  for (const tag of COMPANY_CACHE_TAGS) invalidateTag(tag)
  revalidatePersonLists()
}

// Un champ absent du patch reste undefined : Prisma l'ignore à la mise à jour, donc inchangé.
interface LegalEntityDraft {
  fields: {
    name: string
    legalForm?: LegalForm | null
    siret?: string | null
    vatNumber?: string | null
    rcsCity?: string | null
    rcsNumber?: string | null
    phone?: string | null
    capitalAmount?: number | null
    capitalCurrency?: string | null
  }
  address: { street: string; postalCode: string; city: string; country: string } | null
}

function toLegalEntityDraft(data: Partial<CompanyInput>): LegalEntityDraft | undefined {
  // Après validation (refineLegalEntity), un nom présent garantit aussi un siège complet : aucun champ rempli n'en tient lieu.
  const name = data.legalEntityName
  if (!name) return undefined

  const address =
    data.legalEntityStreet &&
    data.legalEntityPostalCode &&
    data.legalEntityCity &&
    data.legalEntityCountry
      ? {
          street: data.legalEntityStreet,
          postalCode: data.legalEntityPostalCode,
          city: data.legalEntityCity,
          country: data.legalEntityCountry,
        }
      : null
  const capitalAmount = data.legalEntityCapitalAmount
  const capitalCurrency =
    capitalAmount === undefined
      ? undefined
      : capitalAmount === null
        ? null
        : (data.legalEntityCapitalCurrency ?? DEFAULT_CURRENCY)

  return {
    fields: {
      name,
      legalForm: data.legalEntityStatusKey,
      siret: data.legalEntitySiret,
      vatNumber: data.legalEntityVatNumber,
      rcsCity: data.legalEntityRcsCity,
      rcsNumber: isFrenchCountry(address?.country) ? null : data.legalEntityRcsNumber,
      phone: data.legalEntityPhone,
      capitalAmount,
      capitalCurrency,
    },
    address,
  }
}

function legalEntityCreate(slug: string, legal: LegalEntityDraft) {
  return {
    slug,
    ...legal.fields,
    ...(legal.address ? { address: { create: legal.address } } : {}),
  }
}

function toCreateData(data: CompanyWriteData): Prisma.CompanyCreateInput {
  const legal = toLegalEntityDraft(data)
  return {
    ...companyFields(data),
    ...(legal ? { legalEntity: { create: legalEntityCreate(data.slug, legal) } } : {}),
  }
}

interface CurrentLegalEntity {
  addressId: string | null
  publisher: { id: string } | null
}

function addressMutation(legal: LegalEntityDraft, current: CurrentLegalEntity | null) {
  if (legal.address) return { upsert: { create: legal.address, update: legal.address } }
  if (current?.addressId) return { delete: true as const }
  return undefined
}

function legalEntityUpsert(
  data: Partial<CompanyInput>,
  slug: string,
  legal: LegalEntityDraft,
  current: CurrentLegalEntity | null,
): NonNullable<Prisma.CompanyUpdateInput["legalEntity"]> {
  const address = addressMutation(legal, current)
  // Jamais de Publisher créé ici : seule l'entité de l'éditeur en porte un, posé hors de ce formulaire.
  const publisher = current?.publisher
    ? {
        update: {
          vatRegime: data.legalEntityVatRegime,
          vatLiableSince: data.legalEntityVatLiableSince,
        },
      }
    : undefined

  return {
    upsert: {
      create: legalEntityCreate(slug, legal),
      update: {
        ...legal.fields,
        ...(address ? { address } : {}),
        ...(publisher ? { publisher } : {}),
      },
    },
  }
}

function uniqueViolation(err: unknown): CompanyCreateError | null {
  if (!isPrismaError(err, "P2002")) return null

  const constraint = violatedConstraint(err)
  if (constraint?.includes("siret")) return { code: "siret_taken" }
  if (constraint?.includes("LegalEntity_slug")) return { code: "legal_entity_slug_taken" }
  return { code: "slug_taken" }
}

export function createCompany(
  data: CompanyWriteData,
): Promise<DomainResult<CompanySummary, CompanyCreateError>>
export function createCompany(
  data: CompanyWriteData,
  options: typeof AGENT_WRITE,
): Promise<DomainResult<CompanySummary, CompanyCreateError | OwnerLegalEntityError>>
export async function createCompany(
  data: CompanyWriteData,
  options?: typeof AGENT_WRITE,
): Promise<DomainResult<CompanySummary, CompanyCreateError | OwnerLegalEntityError>> {
  if (options && hasOwnerType(data.types) && toLegalEntityDraft(data)) {
    return fail({ code: "owner_legal_entity_locked" })
  }

  try {
    return ok(await prisma.company.create({ data: toCreateData(data), select: SUMMARY_SELECT }))
  } catch (err) {
    const taken = uniqueViolation(err)
    if (taken) return fail(taken)
    throw err
  }
}

type Tx = Prisma.TransactionClient

interface OwnerLockFacts {
  types: readonly CompanyType[]
  legalEntity: { publisher: { id: string } | null } | null
}

// L'ancrage est le Publisher (qu'un agent ne peut pas poser) en plus du type : sans lui, retirer MA_SOCIETE puis écrire l'entité légale contournerait le verrou et réécrirait les mentions légales.
function touchesOwnerLegalEntity(
  current: OwnerLockFacts,
  fields: Partial<CompanyInput>,
  writesLegalEntity: boolean,
): boolean {
  if (writesLegalEntity) {
    const isOwner = hasOwnerType(current.types) || current.legalEntity?.publisher != null
    return isOwner || hasOwnerType(fields.types)
  }
  return hasOwnerType(current.types) && fields.types !== undefined && !hasOwnerType(fields.types)
}

async function writeFields(
  tx: Tx,
  id: CompanyId,
  fields: Partial<CompanyInput>,
  options: typeof AGENT_WRITE | undefined,
): Promise<DomainResult<CompanySummary, CompanyFieldsError | OwnerLegalEntityError>> {
  const updateFieldsOnly = () =>
    tx.company.update({ where: { id }, data: companyFields(fields), select: SUMMARY_SELECT })

  const legal = toLegalEntityDraft(fields)
  if (!legal && !options) return ok(await updateFieldsOnly())

  // Les types et l'éditeur courants se lisent dans la transaction de l'écriture, y compris pour un patch sans entité légale (retrait du type).
  const current = await tx.company.findUnique({
    where: { id },
    select: {
      slug: true,
      types: true,
      legalEntity: { select: { addressId: true, publisher: { select: { id: true } } } },
    },
  })
  if (!current) return fail({ code: "not_found" })
  if (options && touchesOwnerLegalEntity(current, fields, legal !== undefined)) {
    return fail({ code: "owner_legal_entity_locked" })
  }

  if (!legal) return ok(await updateFieldsOnly())

  return ok(
    await tx.company.update({
      where: { id },
      data: {
        ...companyFields(fields),
        legalEntity: legalEntityUpsert(
          fields,
          fields.slug ?? current.slug,
          legal,
          current.legalEntity,
        ),
      },
      select: SUMMARY_SELECT,
    }),
  )
}

async function resolveDetails(
  tx: Tx,
  id: CompanyId,
  section: DetailsSection,
): Promise<DomainResult<string, CompanyWriteError>> {
  const company = await tx.company.findUnique({ where: { id }, select: { details: true } })
  if (!company) return fail({ code: "not_found" })

  return resolveDetailsSection(company.details, section)
}

// Sérialise les écritures d'une entreprise : la version relue ne change plus avant l'écriture qui la suit, et une
// écriture concurrente attend le commit de celle qui tient le verrou.
const lockCompany = (tx: Tx, id: CompanyId): Promise<unknown> =>
  tx.$queryRaw`SELECT id FROM "freelance"."Company" WHERE id = ${id} FOR UPDATE`

// Version lue à l'ouverture du formulaire : relue dans la transaction, une différence refuse l'écriture (un agent a écrit entre-temps).
async function checkVersion(
  tx: Tx,
  id: CompanyId,
  expected: string,
): Promise<DomainResult<true, { code: "not_found" } | StaleError>> {
  const current = await tx.company.findUnique({
    where: { id },
    select: {
      updatedAt: true,
      legalEntity: { select: { updatedAt: true, address: { select: { updatedAt: true } } } },
    },
  })
  if (!current) return fail({ code: "not_found" })
  return companyVersion(current) === expected ? ok(true) : fail({ code: "stale" })
}

export function updateCompany(
  id: CompanyId,
  patch: FieldsPatch,
): Promise<DomainResult<CompanySummary, CompanyFieldsError>>
export function updateCompany(
  id: CompanyId,
  patch: CompanyPatch,
): Promise<DomainResult<CompanySummary, CompanyWriteError>>
export function updateCompany(
  id: CompanyId,
  patch: CompanyPatch,
  options: typeof AGENT_WRITE,
): Promise<DomainResult<CompanySummary, CompanyWriteError | OwnerLegalEntityError>>
export function updateCompany(
  id: CompanyId,
  patch: FieldsPatch,
  expectedVersion: string,
): Promise<DomainResult<CompanySummary, CompanyFieldsError | StaleError>>
export async function updateCompany(
  id: CompanyId,
  patch: CompanyPatch,
  optionsOrVersion?: typeof AGENT_WRITE | string,
): Promise<DomainResult<CompanySummary, CompanyWriteError | OwnerLegalEntityError | StaleError>> {
  const [options, expectedVersion] =
    typeof optionsOrVersion === "string" ? [undefined, optionsOrVersion] : [optionsOrVersion]

  try {
    return await prisma.$transaction(async (tx) => {
      await lockCompany(tx, id)
      if (expectedVersion !== undefined) {
        const version = await checkVersion(tx, id, expectedVersion)
        if (!version.ok) return version
      }
      if (patch.kind === "fields") return writeFields(tx, id, patch.fields, options)

      const details = await resolveDetails(tx, id, patch.detailsSection)
      if (!details.ok) return details
      return writeFields(tx, id, { ...patch.fields, details: details.value }, options)
    })
  } catch (err) {
    const taken = uniqueViolation(err)
    if (taken) return fail(taken)
    // Un P2025 vient aussi d'une instruction secondaire (siège ou Publisher absent) : seule l'absence réelle de l'entreprise vaut « introuvable ».
    if (await isRowGone(err, () => rowExists(prisma.company, { id }))) {
      return fail({ code: "not_found" })
    }
    throw err
  }
}

export async function refreshCompanyLogo(
  id: CompanyId,
): Promise<DomainResult<{ key: string }, CompanyLogoError>> {
  const company = await prisma.company.findUnique({
    where: { id },
    select: { websiteUrl: true, slug: true },
  })
  if (!company) return fail({ code: "not_found" })
  if (!company.websiteUrl) return fail({ code: "no_website" })

  const request = companyLogoRequestSchema.safeParse({
    websiteUrl: company.websiteUrl,
    slug: company.slug,
  })
  if (!request.success) return fail({ code: "invalid_website" })

  const outcome = await retrieveCompanyLogo(request.data.websiteUrl, request.data.slug)
  if (!outcome.ok) return fail({ code: outcome.message })

  await prisma.company.update({ where: { id }, data: { logoFilename: outcome.key } })
  return ok({ key: outcome.key })
}
