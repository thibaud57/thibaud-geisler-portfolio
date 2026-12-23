"use client"

import { useId, useState } from "react"
import { useRouter } from "next/navigation"

import { DevProjectFields } from "@/components/features/admin/dev/projects/DevProjectFields"
import { DetailsCard } from "@/components/features/admin/form/DetailsCard"
import { FormPage } from "@/components/features/admin/form/FormPage"
import type { ComboboxOption } from "@/components/features/admin/form/MultiSelectCombobox"
import {
  RecordFormShell,
  type RecordFormRender,
} from "@/components/features/admin/form/RecordFormShell"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { ADMIN_DEV_PROJECTS_PATH } from "@/lib/admin/routes"
import { DEV_PROJECT_DETAILS_TEMPLATE } from "@/lib/dev/details-template"
import { DEV_PROJECT_FIELD_LABELS as LABELS } from "@/lib/dev/dev-projects"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import type { ProjectId } from "@/lib/ids"
import { createDevProjectAction } from "@/server/actions/dev-projects"
import type { DevProjectFormState } from "@/server/actions/dev-projects.types"
import type { RepoOptions } from "@/server/queries/dev-projects"

interface Props {
  repoOptions: RepoOptions
  publicProjectOptions: readonly ComboboxOption<ProjectId>[]
}

export function NewDevProjectForm(props: Props) {
  const router = useRouter()

  return (
    <RecordFormShell<DevProjectFormState>
      action={createDevProjectAction}
      initialState={INITIAL_FORM_STATE}
      record={null}
      feedback={{
        saved: "Projet créé",
        onSaved: () => {
          router.push(ADMIN_DEV_PROJECTS_PATH)
        },
      }}
    >
      {(form) => <FormBody {...props} {...form} />}
    </RecordFormShell>
  )
}

type BodyProps = Props & RecordFormRender<DevProjectFormState>

function FormBody({ repoOptions, publicProjectOptions, state, formAction, pending }: BodyProps) {
  const formId = useId()
  const handleSubmit = useFormActionSubmit(formAction)
  const [journal, setJournal] = useState(DEV_PROJECT_DETAILS_TEMPLATE)

  return (
    <FormPage
      formId={formId}
      title="Nouveau projet"
      cancelHref={ADMIN_DEV_PROJECTS_PATH}
      pending={pending}
      onSubmit={handleSubmit}
      main={
        <DetailsCard
          formId={formId}
          title={LABELS.journal}
          value={journal}
          onChange={setJournal}
          errors={state.errors.details}
        />
      }
      aside={
        <DevProjectFields
          formId={formId}
          project={null}
          repoOptions={repoOptions}
          publicProjectOptions={publicProjectOptions}
          errors={state.errors}
        />
      }
    />
  )
}
