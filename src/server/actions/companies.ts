"use server"

import "server-only"
import { updateTag } from "next/cache"

import { assertNever } from "@/lib/assert-never"
import { getCurrentUser } from "@/lib/get-current-user"
import { companyIdSchema } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import { companyFormSchema, type CompanyFormInput, type CompanyInput } from "@/lib/schemas/company"
import {
  isPrismaError,
  optionalStringField,
  rowExists,
  stringField,
  stringValues,
} from "@/lib/server-utils"
import {
  createCompany as createCompanyRecord,
  invalidateCompanyCaches,
  updateCompany as updateCompanyRecord,
  type CompanyFieldsError,
  type CompanySummary,
} from "@/server/crm/companies"
import { setCompanyTools, type CompanyToolsError } from "@/server/missions/company-tools"
import { fail, type DomainResult } from "@/server/result"

import { invalidateActiveClientCaches } from "./_support/mission-caches"
import { withFormVersion } from "./_support/record-version"
import {
  deleteEntity,
  domainFailure,
  formStateHandlers,
  saveEntity,
  type ActionEvents,
  type DomainFailure,
} from "./_support/shared"
import {
  type CompanyDeleteState,
  type CompanyFormField,
  type CompanyFormMessage,
  type CompanyFormState,
} from "./companies.types"

// Seule source des champs lus depuis le FormData : désynchronisé du schéma de validation, un échec réafficherait les mauvaises valeurs.
function collectValues(formData: FormData): CompanyFormState["values"] {
  return {
    slug: stringField(formData, "slug"),
    name: stringField(formData, "name"),
    sectors: stringValues(formData, "sectors"),
    size: stringField(formData, "size"),
    websiteUrl: stringField(formData, "websiteUrl"),
    logoFilename: stringField(formData, "logoFilename"),
    types: stringValues(formData, "types"),
    relationStatus: optionalStringField(formData, "relationStatus"),
    zones: stringValues(formData, "zones"),
    notes: optionalStringField(formData, "notes"),
    details: optionalStringField(formData, "details"),
    legalEntityName: optionalStringField(formData, "legalEntityName"),
    legalEntityStatusKey: optionalStringField(formData, "legalEntityStatusKey"),
    legalEntitySiret: optionalStringField(formData, "legalEntitySiret"),
    legalEntityVatNumber: optionalStringField(formData, "legalEntityVatNumber"),
    legalEntityRcsCity: optionalStringField(formData, "legalEntityRcsCity"),
    legalEntityRcsNumber: optionalStringField(formData, "legalEntityRcsNumber"),
    legalEntityPhone: optionalStringField(formData, "legalEntityPhone"),
    legalEntityCapitalAmount: optionalStringField(formData, "legalEntityCapitalAmount"),
    legalEntityCapitalCurrency: optionalStringField(formData, "legalEntityCapitalCurrency"),
    legalEntityStreet: optionalStringField(formData, "legalEntityStreet"),
    legalEntityPostalCode: optionalStringField(formData, "legalEntityPostalCode"),
    legalEntityCity: optionalStringField(formData, "legalEntityCity"),
    legalEntityCountry: optionalStringField(formData, "legalEntityCountry"),
    legalEntityVatLiableSince: optionalStringField(formData, "legalEntityVatLiableSince"),
    legalEntityVatRegime: optionalStringField(formData, "legalEntityVatRegime"),
  }
}

// Deux champs répétés, un id vide pour un nouvel outil : l'ordre de saisie fixe la position.
function collectTools(formData: FormData): { id: string | undefined; name: string }[] {
  const ids = stringValues(formData, "toolIds")
  return stringValues(formData, "toolNames").map((name, index) => {
    const id = ids[index]
    return { id: id === "" ? undefined : id, name }
  })
}

const failure = domainFailure<CompanyInput, CompanyFormMessage, CompanyFormField>

function mapDomainError(
  error: CompanyFieldsError | CompanyToolsError,
  values: CompanyFormState["values"],
): DomainFailure<CompanyFormState> {
  switch (error.code) {
    case "slug_taken":
      return failure(
        values,
        { slug: ["Ce slug est déjà utilisé par une autre entreprise"] },
        "slug_taken",
      )
    case "siret_taken":
      return failure(
        values,
        { legalEntitySiret: ["Ce SIRET est déjà porté par une autre entité légale"] },
        "siret_taken",
      )
    case "legal_entity_slug_taken":
      return failure(
        values,
        { legalEntityName: ["Une entité légale porte déjà l'identifiant de cette entreprise"] },
        null,
      )
    case "not_found":
    case "company_not_found":
      return failure(values, {}, "company_not_found", true)
    case "tool_not_found":
      // L'invalidation recharge la fiche sur la liste réellement enregistrée.
      return failure(
        values,
        { tools: ["Un des outils n'existe plus, recharge la page"] },
        null,
        true,
      )
    default:
      return assertNever(error)
  }
}

// Nom et logo d'un client actif s'affichent dans le menu du layout admin.
function updateCompanyCaches(): void {
  invalidateCompanyCaches(updateTag)
  invalidateActiveClientCaches()
}

const companyExists = (id: string) => rowExists(prisma.company, { id })

type CompanyWriteError = CompanyFieldsError | StaleError

// Les outils s'écrivent après la fiche, dans leur propre transaction : une erreur d'outils laisse la fiche enregistrée.
function withTools(
  persist: (fields: CompanyInput) => Promise<DomainResult<CompanySummary, CompanyWriteError>>,
) {
  return async ({
    tools,
    ...fields
  }: CompanyFormInput): Promise<
    DomainResult<CompanySummary, CompanyWriteError | CompanyToolsError>
  > => {
    const saved = await persist(fields)
    if (!saved.ok) return saved
    const written = await setCompanyTools(companyIdSchema.parse(saved.value.id), { tools })
    return written.ok ? saved : written
  }
}

function saveCompany(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (fields: CompanyInput) => Promise<DomainResult<CompanySummary, CompanyWriteError>>,
): Promise<CompanyFormState> {
  const values = collectValues(formData)

  return saveEntity<
    CompanyFormInput,
    CompanyFormState,
    CompanySummary,
    CompanyWriteError | CompanyToolsError
  >({
    actionName,
    events,
    schema: companyFormSchema,
    input: { ...values, tools: collectTools(formData) },
    persist: withTools(persist),
    successLogFields: (data) => ({ slug: data.slug }),
    invalidateCaches: updateCompanyCaches,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers<CompanyFormInput>(values),
  })
}

export async function createCompany(
  _prevState: CompanyFormState,
  formData: FormData,
): Promise<CompanyFormState> {
  // Défense en profondeur dans chaque action exportée, hors du try : une Server Action exportée
  // est joignable sans passer par la page, le layout protégé ne couvre que l'affichage.
  await getCurrentUser()

  return saveCompany(
    "createCompany",
    { success: "company:created", failure: "company:create_failed" },
    formData,
    createCompanyRecord,
  )
}

export async function updateCompany(
  id: string,
  _prevState: CompanyFormState,
  formData: FormData,
): Promise<CompanyFormState> {
  await getCurrentUser()

  return saveCompany(
    "updateCompany",
    { success: "company:updated", failure: "company:update_failed" },
    formData,
    withFormVersion(formData, async (data: CompanyInput, version) => {
      // Un id invalide ne désigne aucune fiche : même réponse qu'une entreprise supprimée, sous l'instrumentation de l'action.
      const parsedId = companyIdSchema.safeParse(id)
      if (!parsedId.success) return fail({ code: "not_found" })
      return updateCompanyRecord(parsedId.data, { kind: "fields", fields: data }, version)
    }),
  )
}

export async function deleteCompany(id: string): Promise<CompanyDeleteState> {
  await getCurrentUser()

  return deleteEntity<CompanyDeleteState>({
    actionName: "deleteCompany",
    events: { success: "company:deleted", failure: "company:delete_failed" },
    successLogFields: { id },
    exists: () => companyExists(id),
    // L'entité part avec l'entreprise, sauf si elle sert aux pages légales (éditeur, sous-traitant) : sa suppression les emporterait par cascade.
    destroy: () =>
      prisma.$transaction(async (tx) => {
        const company = await tx.company.findUnique({
          where: { id },
          select: {
            legalEntity: {
              select: {
                id: true,
                addressId: true,
                publisher: { select: { id: true } },
                _count: { select: { processings: true } },
              },
            },
          },
        })
        await tx.company.delete({ where: { id } })

        const entity = company?.legalEntity
        if (entity && !entity.publisher && entity._count.processings === 0) {
          await tx.legalEntity.delete({ where: { id: entity.id } })
          if (entity.addressId) await tx.address.delete({ where: { id: entity.addressId } })
        }
      }),
    invalidateCaches: updateCompanyCaches,
    onSuccess: () => ({ ok: true, errors: {}, message: null }),
    mapError: (err) =>
      isPrismaError(err, "P2003") ? { ok: false, errors: {}, message: "company_in_use" } : null,
    onUnknownError: () => ({ ok: false, errors: {}, message: "unknown_error" }),
  })
}
