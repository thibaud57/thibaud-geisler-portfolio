"use client"

import { useId, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"

import { DevProjectFields } from "@/components/features/admin/dev/projects/DevProjectFields"
import { DevProjectLinksCard } from "@/components/features/admin/dev/projects/DevProjectLinksCard"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import { HeaderSubtitle, RecordHeading } from "@/components/features/admin/display/RecordPageHeader"
import { DetailsCard } from "@/components/features/admin/form/DetailsCard"
import { FormBar } from "@/components/features/admin/form/FormBar"
import { FormColumns } from "@/components/features/admin/form/FormColumns"
import type { ComboboxOption } from "@/components/features/admin/form/MultiSelectCombobox"
import {
  RecordFormShell,
  type RecordFormRender,
} from "@/components/features/admin/form/RecordFormShell"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { ADMIN_DEV_PROJECTS_PATH } from "@/lib/admin/routes"
import { DEV_PROJECT_GONE_TOAST } from "@/lib/admin/toasts"
import { DEV_PROJECT_DETAILS_TEMPLATE } from "@/lib/dev/details-template"
import {
  DEV_PROJECT_FIELD_LABELS as LABELS,
  DEV_PROJECT_STATUS_ICONS,
  DEV_PROJECT_STATUS_LABELS,
  devProjectGlyph,
} from "@/lib/dev/dev-projects"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import type { ProjectId } from "@/lib/ids"
import { updateDevProjectAction } from "@/server/actions/dev-projects"
import type { DevProjectFormState } from "@/server/actions/dev-projects.types"
import type { DevProjectPageData, RepoOptions } from "@/server/queries/dev-projects"

interface Props {
  project: DevProjectPageData
  repoOptions: RepoOptions
  publicProjectOptions: readonly ComboboxOption<ProjectId>[]
  // Rendus entre la barre et les colonnes.
  children?: ReactNode
}

export function DevProjectEditor({ project, ...rest }: Props) {
  const router = useRouter()

  return (
    <RecordFormShell<DevProjectFormState>
      action={updateDevProjectAction.bind(null, project.id)}
      initialState={INITIAL_FORM_STATE}
      record={project}
      feedback={{
        saved: "Projet mis à jour",
        onSaved: () => {
          router.push(ADMIN_DEV_PROJECTS_PATH)
        },
        gone: { code: "dev_project_not_found", toast: DEV_PROJECT_GONE_TOAST },
      }}
    >
      {(form) => <EditorBody project={project} {...rest} {...form} />}
    </RecordFormShell>
  )
}

type BodyProps = Props & RecordFormRender<DevProjectFormState>

// Le journal seul est dans la balise du formulaire ; les champs et la barre le visent par `form`.
function EditorBody({
  project,
  repoOptions,
  publicProjectOptions,
  children,
  state,
  formAction,
  pending,
}: BodyProps) {
  const formId = useId()
  const handleSubmit = useFormActionSubmit(formAction)
  // Un bilan vidé est stocké nul : il rouvre sur le gabarit.
  const [journal, setJournal] = useState(project.details ?? DEV_PROJECT_DETAILS_TEMPLATE)

  return (
    <div className="flex flex-col gap-4">
      <FormBar cancelHref={ADMIN_DEV_PROJECTS_PATH} pending={pending} formId={formId}>
        <RecordHeading
          leading={<GlyphTile icon={devProjectGlyph(project.repo)} size="lg" />}
          title={project.name}
          badges={
            <EnumBadge
              label={DEV_PROJECT_STATUS_LABELS[project.status]}
              icon={DEV_PROJECT_STATUS_ICONS[project.status]}
            />
          }
          subtitle={<HeaderSubtitle>{project.description}</HeaderSubtitle>}
        />
      </FormBar>
      {children}
      <FormColumns
        main={
          <form id={formId} onSubmit={handleSubmit} noValidate>
            <RecordVersionField record={project} />
            <DetailsCard
              formId={formId}
              title={LABELS.journal}
              value={journal}
              onChange={setJournal}
              errors={state.errors.details}
            />
          </form>
        }
        aside={
          <>
            <DevProjectFields
              formId={formId}
              project={project}
              repoOptions={repoOptions}
              publicProjectOptions={publicProjectOptions}
              errors={state.errors}
            />
            <DevProjectLinksCard project={project} />
          </>
        }
      />
    </div>
  )
}
