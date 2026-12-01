"use client"

import { useActionState, useId, useState } from "react"
import { useRouter } from "next/navigation"

import { CheckboxGroupField } from "@/components/features/admin/form/CheckboxGroupField"
import { CompanyLogoCard } from "@/components/features/admin/companies/CompanyLogoCard"
import { CompanyRelationCard } from "@/components/features/admin/companies/CompanyRelationCard"
import { LegalEntityCard } from "@/components/features/admin/companies/LegalEntityCard"
import { DetailsCard } from "@/components/features/admin/form/DetailsCard"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormCard } from "@/components/features/admin/form/FormCard"
import { FormPage } from "@/components/features/admin/form/FormPage"
import { MultiSelectCombobox } from "@/components/features/admin/form/MultiSelectCombobox"
import { NotesCard } from "@/components/features/admin/form/NotesCard"
import { FormField } from "@/components/ui/form-field"

import type { CompanySector, Zone } from "@/generated/prisma/client"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { STALE_RECORD_TOAST } from "@/lib/admin/toasts"
import {
  COMPANY_FIELD_LABELS,
  COMPANY_SECTION_TITLES,
  COMPANY_SECTOR_LABELS,
  COMPANY_TYPE_ICONS,
  COMPANY_TYPE_LABELS,
} from "@/lib/crm/companies"
import { COMPANY_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import { COMPANY_SECTORS, COMPANY_TYPES } from "@/lib/schemas/company"
import { sortZones, ZONE_OPTIONS } from "@/lib/crm/zones"
import { createCompany, updateCompany } from "@/server/actions/companies"
import { initialCompanyFormState, type CompanyFormState } from "@/server/actions/companies.types"
import type { AssetEntry } from "@/server/queries/assets"
import type { AdminCompanyDetail } from "@/server/queries/companies"

const SECTOR_OPTIONS = COMPANY_SECTORS.map((value) => ({
  value,
  label: COMPANY_SECTOR_LABELS[value],
}))

interface Props {
  company: AdminCompanyDetail | null
  // Version lue à l'ouverture (`companyVersion`), null à la création.
  version: string | null
  logoAssets: readonly AssetEntry[]
  relatedCards?: React.ReactNode
  legalEntityAction?: React.ReactNode
}

export function CompanyForm({ company, version, ...rest }: Props) {
  const router = useRouter()
  const action = company ? updateCompany.bind(null, company.id) : createCompany
  const [state, formAction, pending] = useActionState(action, initialCompanyFormState)
  const handleSubmit = useFormActionSubmit(formAction)

  useSaveFeedback(state, {
    saved: company ? "Entreprise mise à jour" : "Entreprise créée",
    onSaved: () => {
      router.push(ADMIN_COMPANIES_PATH)
    },
    messages: { company_stale: STALE_RECORD_TOAST },
    gone: { code: "company_not_found", toast: "Cette entreprise a été supprimée" },
  })

  // Clé sur la version : le router.refresh() du fil recharge les champs sur les valeurs écrites par l'agent. L'état de l'action et son retour (toast, redirection) vivent au-dessus de cette clé : un enregistrement change la version, sans quoi le remontage perdrait son propre retour.
  return (
    <CompanyFormBody
      key={version ?? "new"}
      company={company}
      version={version}
      state={state}
      pending={pending}
      onSubmit={handleSubmit}
      {...rest}
    />
  )
}

interface BodyProps extends Omit<Props, "version"> {
  version: string | null
  state: CompanyFormState
  pending: boolean
  onSubmit: React.ComponentProps<typeof FormPage>["onSubmit"]
}

function CompanyFormBody({
  company,
  version,
  logoAssets,
  relatedCards,
  legalEntityAction,
  state,
  pending,
  onSubmit,
}: BodyProps) {
  const formId = useId()
  const [sectors, setSectors] = useState<readonly CompanySector[]>(company?.sectors ?? [])
  const [zones, setZones] = useState<readonly Zone[]>(company?.zones ?? [])
  // Le gabarit ne s'applique qu'à la création : une fiche existante garde son contenu enregistré, vide ou non.
  const [details, setDetails] = useState(
    company ? (company.details ?? "") : COMPANY_DETAILS_TEMPLATE,
  )
  const [logoFilename, setLogoFilename] = useState<string | null>(company?.logoFilename ?? null)
  const [slug, setSlug] = useState(company?.slug ?? "")
  const [websiteUrl, setWebsiteUrl] = useState(company?.websiteUrl ?? "")

  return (
    <FormPage
      title={company ? company.name : "Nouvelle entreprise"}
      cancelHref={ADMIN_COMPANIES_PATH}
      pending={pending}
      onSubmit={onSubmit}
      main={
        <>
          {version !== null && <input type="hidden" name="version" value={version} />}

          <FormCard title={COMPANY_SECTION_TITLES.identity} columns={2}>
            <FieldInput
              id={`${formId}-name`}
              name="name"
              label={COMPANY_FIELD_LABELS.name}
              defaultValue={company?.name ?? ""}
              placeholder="Acme SAS"
              errors={state.errors.name}
            />

            <FieldInput
              id={`${formId}-slug`}
              name="slug"
              label={COMPANY_FIELD_LABELS.slug}
              value={slug}
              onChange={(event) => {
                setSlug(event.target.value)
              }}
              placeholder="acme"
              errors={state.errors.slug}
            />

            <div className="sm:col-span-2">
              <FieldInput
                id={`${formId}-websiteUrl`}
                name="websiteUrl"
                label={COMPANY_FIELD_LABELS.websiteUrl}
                type="url"
                value={websiteUrl}
                onChange={(event) => {
                  setWebsiteUrl(event.target.value)
                }}
                placeholder="https://"
                errors={state.errors.websiteUrl}
              />
            </div>

            <div className="sm:col-span-2">
              <FormField
                id={`${formId}-zones`}
                label={COMPANY_FIELD_LABELS.zones}
                errors={state.errors.zones}
              >
                <MultiSelectCombobox
                  id={`${formId}-zones`}
                  name="zones"
                  options={ZONE_OPTIONS}
                  selected={zones}
                  onChange={(next) => {
                    setZones(sortZones(next))
                  }}
                  placeholder="Ajouter une localité"
                  searchPlaceholder="Chercher une localité"
                  emptyMessage="Aucune localité ne correspond."
                  ariaInvalid={!!state.errors.zones?.length}
                  ariaDescribedby={`${formId}-zones-error`}
                />
              </FormField>
            </div>
          </FormCard>

          <FormCard
            title={COMPANY_SECTION_TITLES.classification}
            description="Cochez les types, cherchez puis ajoutez les secteurs."
          >
            <CheckboxGroupField
              id={`${formId}-types`}
              name="types"
              label={COMPANY_FIELD_LABELS.types}
              options={COMPANY_TYPES}
              labels={COMPANY_TYPE_LABELS}
              icons={COMPANY_TYPE_ICONS}
              defaultValue={company?.types ?? []}
              errors={state.errors.types}
              help="Au moins un type est requis."
            />

            <FormField
              id={`${formId}-sectors`}
              label={COMPANY_FIELD_LABELS.sectors}
              errors={state.errors.sectors}
            >
              <MultiSelectCombobox
                id={`${formId}-sectors`}
                name="sectors"
                options={SECTOR_OPTIONS}
                selected={sectors}
                onChange={setSectors}
                placeholder="Ajouter un secteur"
                searchPlaceholder="Chercher un secteur"
                emptyMessage="Aucun secteur ne correspond."
                ariaInvalid={!!state.errors.sectors?.length}
                ariaDescribedby={`${formId}-sectors-error`}
              />
            </FormField>
          </FormCard>

          <DetailsCard
            formId={formId}
            title={COMPANY_SECTION_TITLES.details}
            value={details}
            onChange={setDetails}
            errors={state.errors.details}
          />

          {relatedCards}
        </>
      }
      aside={
        <>
          <CompanyRelationCard
            formId={formId}
            errors={state.errors}
            defaults={{
              relationStatus: company?.relationStatus ?? "ACTIVE",
              size: company?.size ?? null,
            }}
          />

          <CompanyLogoCard
            logoFilename={logoFilename}
            onLogoFilenameChange={setLogoFilename}
            logoAssets={logoAssets}
            websiteUrl={websiteUrl}
            slug={slug}
            error={state.errors.logoFilename?.[0]}
          />

          <LegalEntityCard
            formId={formId}
            errors={state.errors}
            legalEntity={company?.legalEntity ?? null}
            action={legalEntityAction}
          />

          <NotesCard
            formId={formId}
            title={COMPANY_SECTION_TITLES.notes}
            errors={state.errors.notes}
            defaultValue={company?.notes}
            placeholder="Éditeur de logiciels | TypeScript/React"
          />
        </>
      }
    />
  )
}
