"use client"

import { useState } from "react"

import { describedBy } from "@/components/features/admin/form/field-aria"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormCard } from "@/components/features/admin/form/FormCard"
import {
  MultiSelectCombobox,
  type ComboboxOption,
} from "@/components/features/admin/form/MultiSelectCombobox"
import { ReadOnlyField } from "@/components/features/admin/form/ReadOnlyField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import { SingleSelectCombobox } from "@/components/features/admin/form/SingleSelectCombobox"
import { FormField } from "@/components/ui/form-field"
import {
  DEV_PROJECT_FIELD_LABELS as LABELS,
  DEV_PROJECT_STATUS_ICONS,
  DEV_PROJECT_STATUS_LABELS,
  DEV_PROJECT_STATUSES,
} from "@/lib/dev/dev-projects"
import type { ProjectId } from "@/lib/ids"
import type { DevProjectFormState } from "@/server/actions/dev-projects.types"
import type { DevProjectPageData, RepoOptions } from "@/server/queries/dev-projects"

const NO_REPO_LABEL = "Aucun dépôt"

interface Props {
  formId: string
  // `null` en création.
  project: DevProjectPageData | null
  repoOptions: RepoOptions
  publicProjectOptions: readonly ComboboxOption<ProjectId>[]
  errors: DevProjectFormState["errors"]
}

export function DevProjectFields({
  formId,
  project,
  repoOptions,
  publicProjectOptions,
  errors,
}: Props) {
  const [repo, setRepo] = useState(project?.repo ?? null)
  const [publicProjectIds, setPublicProjectIds] = useState<readonly ProjectId[]>(
    () => project?.publicProjects.map(({ id }) => id) ?? [],
  )
  const publicProjectsId = `${formId}-publicProjectIds`

  return (
    <FormCard title={LABELS.project} columns={2}>
      <FieldInput
        id={`${formId}-name`}
        form={formId}
        name="name"
        label={LABELS.name}
        defaultValue={project?.name ?? ""}
        placeholder="Agent de veille"
        errors={errors.name}
      />
      <SelectField
        id={`${formId}-status`}
        form={formId}
        name="status"
        label={LABELS.status}
        options={DEV_PROJECT_STATUSES}
        labels={DEV_PROJECT_STATUS_LABELS}
        icons={DEV_PROJECT_STATUS_ICONS}
        defaultValue={project?.status ?? "CONCEPTION"}
        errors={errors.status}
      />
      <div className="sm:col-span-2">
        <FieldInput
          id={`${formId}-description`}
          form={formId}
          name="description"
          label={LABELS.description}
          defaultValue={project?.description ?? ""}
          placeholder="Ce que fait le projet, en une ligne"
          errors={errors.description}
        />
      </div>
      <div className="min-w-0 sm:col-span-2">
        {repoOptions.status === "available" ? (
          <SingleSelectCombobox
            id={`${formId}-repo`}
            form={formId}
            name="repo"
            label={LABELS.repo}
            options={repoOptions.repos.map(({ value, archived }) => ({
              value,
              label: value,
              ...(archived && { secondary: "archivé" }),
            }))}
            value={repo}
            onChange={setRepo}
            noneLabel={NO_REPO_LABEL}
            placeholder={NO_REPO_LABEL}
            searchPlaceholder="Chercher un dépôt"
            emptyMessage="Aucun dépôt ne correspond."
            errors={errors.repo}
          />
        ) : (
          // Sans `name` : le dépôt ne part pas avec le formulaire, il reste inchangé.
          <ReadOnlyField
            id={`${formId}-repo`}
            label={LABELS.repo}
            value={project?.repo ?? NO_REPO_LABEL}
            help="Liste des dépôts indisponible pour le moment."
          />
        )}
      </div>
      <div className="sm:col-span-2">
        <FieldInput
          id={`${formId}-siteUrl`}
          form={formId}
          name="siteUrl"
          label={LABELS.site}
          type="url"
          defaultValue={project?.siteUrl ?? ""}
          placeholder="https://veille.example.com"
          errors={errors.siteUrl}
        />
      </div>
      <div className="min-w-0 sm:col-span-2">
        <FormField
          id={publicProjectsId}
          label={LABELS.publicProjects}
          errors={errors.publicProjectIds}
        >
          <MultiSelectCombobox
            id={publicProjectsId}
            form={formId}
            name="publicProjectIds"
            options={publicProjectOptions}
            selected={publicProjectIds}
            onChange={setPublicProjectIds}
            placeholder="Ajouter un projet public"
            searchPlaceholder="Chercher un projet public"
            emptyMessage="Aucun projet public ne correspond."
            ariaInvalid={!!errors.publicProjectIds?.length}
            ariaDescribedby={describedBy(publicProjectsId, undefined)}
          />
        </FormField>
      </div>
    </FormCard>
  )
}
