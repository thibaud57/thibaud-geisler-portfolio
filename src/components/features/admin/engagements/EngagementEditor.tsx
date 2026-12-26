"use client"

import { useId, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"

import { CompanyHeading } from "@/components/features/admin/display/CompanyPageHeader"
import { HeaderSubtitle } from "@/components/features/admin/display/RecordPageHeader"
import { EngagementNotesCard } from "@/components/features/admin/engagements/EngagementNotesCard"
import { DetailsCard } from "@/components/features/admin/form/DetailsCard"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormBar } from "@/components/features/admin/form/FormBar"
import { FormCard } from "@/components/features/admin/form/FormCard"
import { FormColumns } from "@/components/features/admin/form/FormColumns"
import {
  RecordFormShell,
  type RecordFormRender,
} from "@/components/features/admin/form/RecordFormShell"
import { ReadOnlyField } from "@/components/features/admin/form/ReadOnlyField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { MonthField } from "@/components/features/admin/opportunities/MonthField"
import { StatusDot } from "@/components/ui/status-dot"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { ADMIN_HISTORY_PATH } from "@/lib/admin/routes"
import { ENGAGEMENT_GONE_TOAST } from "@/lib/admin/toasts"
import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import {
  ENGAGEMENT_FIELD_LABELS as LABELS,
  engagementHasEndMonth,
  engagementSubject,
} from "@/lib/crm/engagements"
import { formatStartMonth, toMonthValue } from "@/lib/crm/opportunities"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { viaLabelOf } from "@/lib/missions/mission-view"
import { NONE_LABEL } from "@/lib/schemas/none-value"
import { saveEngagementJournalAction } from "@/server/actions/engagements"
import type { EngagementJournalFormState } from "@/server/actions/engagements.types"
import type { EngagementPageData } from "@/server/queries/engagements"

interface Props {
  engagement: EngagementPageData
  // En lecture seule, rendus par la page.
  facts: ReactNode
  links: ReactNode
}

export function EngagementEditor({ engagement, ...readOnly }: Props) {
  const router = useRouter()

  return (
    <RecordFormShell<EngagementJournalFormState>
      action={saveEngagementJournalAction.bind(null, engagement.id)}
      initialState={INITIAL_FORM_STATE}
      record={engagement}
      feedback={{
        saved: "Expérience mise à jour",
        onSaved: () => {
          router.push(ADMIN_HISTORY_PATH)
        },
        gone: { code: "engagement_not_found", toast: ENGAGEMENT_GONE_TOAST },
      }}
    >
      {(form) => <EditorBody engagement={engagement} {...readOnly} {...form} />}
    </RecordFormShell>
  )
}

type BodyProps = Props & RecordFormRender<EngagementJournalFormState>

// Le journal seul est dans la balise du formulaire : les notes ont les leurs, et des formulaires ne s'imbriquent pas. Les champs de Sortie et la barre le visent par `form`.
function EditorBody({ engagement, facts, links, state, formAction, pending }: BodyProps) {
  const formId = useId()
  const handleSubmit = useFormActionSubmit(formAction)
  const { company, ongoing, via } = engagement
  const { exitRole, endMonth, details } = engagement.journalFields
  // La fin d'une mission freelance vient de ses phases : elle se lit, sans se saisir.
  const hasEndMonth = engagementHasEndMonth(engagement.contract)
  const [endMonthValue, setEndMonthValue] = useState(endMonth ? toMonthValue(endMonth) : "")
  // Un bilan vidé est stocké nul : il rouvre sur le gabarit.
  const [journal, setJournal] = useState(details ?? ENGAGEMENT_DETAILS_TEMPLATE)

  return (
    <div className="flex flex-col gap-4">
      <FormBar
        cancelHref={ADMIN_HISTORY_PATH}
        pending={pending}
        formId={formId}
        actions={
          ongoing ? (
            <span className="mr-2 inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-muted-foreground">
              <StatusDot tone="success" />
              En cours
            </span>
          ) : null
        }
      >
        <CompanyHeading
          company={{
            name: engagementSubject(engagement),
            logoFilename: company?.logoFilename ?? null,
          }}
          subtitle={company === null ? null : <HeaderSubtitle>{engagement.title}</HeaderSubtitle>}
          via={viaLabelOf(via)}
        />
      </FormBar>
      {facts}
      <FormColumns
        main={
          <form id={formId} onSubmit={handleSubmit} noValidate>
            <RecordVersionField record={engagement} />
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
            <FormCard
              title="Sortie"
              description={
                hasEndMonth ? undefined : "Le mois de fin vient des phases de la mission."
              }
              columns={2}
            >
              <FieldInput
                id={`${formId}-exitRole`}
                form={formId}
                name="exitRole"
                label={LABELS.exitRole}
                defaultValue={exitRole ?? ""}
                errors={state.errors.exitRole}
              />
              {hasEndMonth ? (
                <MonthField
                  id={`${formId}-endMonth`}
                  form={formId}
                  name="endMonth"
                  label={LABELS.endMonth}
                  errors={state.errors.endMonth}
                  value={endMonthValue}
                  onChange={setEndMonthValue}
                />
              ) : (
                <ReadOnlyField
                  id={`${formId}-endMonth`}
                  label={LABELS.endMonth}
                  value={formatStartMonth(engagement.period.end) ?? NONE_LABEL}
                />
              )}
            </FormCard>
            <EngagementNotesCard opportunityId={engagement.id} notes={engagement.notes} />
            {links}
          </>
        }
      />
    </div>
  )
}
