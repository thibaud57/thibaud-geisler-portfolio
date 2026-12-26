"use server"

import "server-only"
import { revalidatePath, updateTag } from "next/cache"

import { ADMIN_ASSETS_PATH } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import { getCurrentUser } from "@/lib/get-current-user"
import { companyIdSchema, type CompanyId } from "@/lib/ids"
import type { StaleError } from "@/lib/record-version"
import { companyFormSchema, type CompanyFormInput, type CompanyInput } from "@/lib/schemas/company"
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
import { setCompanyTools, type CompanyToolsError } from "@/server/missions/company-tools"
import { fail, type DomainResult, type Refusable } from "@/server/result"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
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
    legalEntityVatRegimeSince: optionalStringField(formData, "legalEntityVatRegimeSince"),
    legalEntityVatReturnFrequency: optionalStringField(formData, "legalEntityVatReturnFrequency"),
  }
}

// Deux champs répétés, un id vide pour un nouvel outil : l'ordre de saisie fixe la position.
function collectTools(
  formData: FormData,
): { id: string | undefined; name: string; kind: string | undefined }[] {
  const ids = stringValues(formData, "toolIds")
  const kinds = stringValues(formData, "toolKinds")
  return stringValues(formData, "toolNames").map((name, index) => {
    const id = ids[index]
    return { id: id === "" ? undefined : id, name, kind: kinds[index] }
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
        { tools: ["Un des outils n'existe plus, rechargez la page"] },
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
  revalidateAdminPages()
}

// La suppression retire aussi le logo du bucket admin : l'écran des assets le liste encore sinon.
function updateDeletedCompanyCaches(): void {
  updateCompanyCaches()
  revalidatePath(ADMIN_ASSETS_PATH)
}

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
        contractDocuments: error.contractDocuments,
        phases: error.phases,
        invoices: error.invoices,
        expenses: error.expenses,
        loans: error.loans,
        placements: error.placements,
        bankAccounts: error.bankAccounts,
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
