"use server"

import "server-only"
import { revalidatePath, updateTag } from "next/cache"

import { ADMIN_ASSETS_PATH } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { getCurrentUser } from "@/lib/get-current-user"
import { companyIdSchema, type CompanyId } from "@/lib/ids"
import type { StaleError } from "@/lib/record-version"
import { companySchema, type CompanyInput } from "@/lib/schemas/company"
import { optionalStringField, stringField, stringValues } from "@/lib/server-utils"
import {
  createCompany as createCompanyRecord,
  deleteCompany as deleteCompanyRecord,
  invalidateCompanyCaches,
  updateCompany as updateCompanyRecord,
  type CompanyDeleteError,
  type CompanyFieldsError,
  type CompanySummary,
} from "@/server/crm/companies"
import { fail, type DomainResult, type Refusable } from "@/server/result"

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

const failure = domainFailure<CompanyInput, CompanyFormMessage>

function mapDomainError(
  error: CompanyFieldsError,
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
      return failure(values, {}, "company_not_found", true)
    default:
      return assertNever(error)
  }
}

function updateCompanyCaches(): void {
  invalidateCompanyCaches(updateTag)
}

// La suppression retire aussi le logo du bucket admin : l'écran des assets le liste encore sinon.
function updateDeletedCompanyCaches(): void {
  updateCompanyCaches()
  revalidatePath(ADMIN_ASSETS_PATH)
}

function saveCompany(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  persist: (
    data: CompanyInput,
  ) => Promise<DomainResult<CompanySummary, CompanyFieldsError | StaleError>>,
): Promise<CompanyFormState> {
  const values = collectValues(formData)

  return saveEntity<
    CompanyInput,
    CompanyFormState,
    CompanySummary,
    CompanyFieldsError | StaleError
  >({
    actionName,
    events,
    schema: companySchema,
    input: values,
    persist,
    successLogFields: (data) => ({ slug: data.slug }),
    invalidateCaches: updateCompanyCaches,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers(values),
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

function refuseCompanyDeletion(error: Refusable<CompanyDeleteError>): CompanyDeleteState {
  switch (error.code) {
    case "company_is_owner":
      return { ok: false, errors: {}, message: "company_is_owner" }
    case "company_in_use":
      return {
        ok: false,
        errors: {},
        message: "company_in_use",
        opportunities: error.opportunities,
        projects: error.projects,
      }
    default:
      return assertNever(error)
  }
}

export async function deleteCompany(rawId: string): Promise<CompanyDeleteState> {
  await getCurrentUser()

  return deleteEntity<CompanyDeleteState, CompanyId, CompanyDeleteError>({
    actionName: "deleteCompany",
    events: { success: "company:deleted", failure: "company:delete_failed" },
    rawId,
    idSchema: companyIdSchema,
    successLogFields: (id) => ({ id }),
    run: deleteCompanyRecord,
    refuse: refuseCompanyDeletion,
    invalidateCaches: updateDeletedCompanyCaches,
    onSuccess: () => ({ ok: true, errors: {}, message: null }),
    onUnknownError: () => ({ ok: false, errors: {}, message: "unknown_error" }),
  })
}
