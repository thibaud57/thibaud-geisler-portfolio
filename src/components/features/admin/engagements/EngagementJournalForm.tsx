"use client"

import { useId, useState } from "react"
import { useRouter } from "next/navigation"

import { DetailsCard } from "@/components/features/admin/form/DetailsCard"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormCard } from "@/components/features/admin/form/FormCard"
import { FormPage } from "@/components/features/admin/form/FormPage"
import {
  RecordFormShell,
  type RecordFormRender,
} from "@/components/features/admin/form/RecordFormShell"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { ReadOnlyField } from "@/components/features/admin/form/ReadOnlyField"
import { MonthField } from "@/components/features/admin/opportunities/MonthField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { engagementPagePath } from "@/lib/admin/routes"
import { ENGAGEMENT_GONE_TOAST } from "@/lib/admin/toasts"
import { CONTRACT_STATUS_LABELS, WORK_MODE_LABELS } from "@/lib/contract-terms"
import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import {
  ENGAGEMENT_FIELD_LABELS as LABELS,
  engagementHasEndMonth,
  engagementSubject,
} from "@/lib/crm/engagements"
import {
  formatDays,
  formatStartMonth,
  OPPORTUNITY_FIELD_LABELS,
  toMonthValue,
} from "@/lib/crm/opportunities"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { NONE_LABEL } from "@/lib/schemas/none-value"
import { saveEngagementJournalAction } from "@/server/actions/engagements"
import type { EngagementJournalFormState } from "@/server/actions/engagements.types"
import type { EngagementPageData } from "@/server/queries/engagements"

export type EngagementJournalFormData = Pick<
  EngagementPageData,
  | "id"
  | "title"
  | "role"
  | "contract"
  | "period"
  | "daysPerWeek"
  | "workMode"
  | "onSiteDays"
  | "journalFields"
  | "version"
> & { readonly company: { readonly name: string } | null }

export function EngagementJournalForm({ engagement }: { engagement: EngagementJournalFormData }) {
  const router = useRouter()

  return (
    <RecordFormShell<EngagementJournalFormState>
      action={saveEngagementJournalAction.bind(null, engagement.id)}
      initialState={INITIAL_FORM_STATE}
      record={engagement}
      feedback={{
        saved: "Journal mis à jour",
        onSaved: () => {
          router.push(engagementPagePath(engagement.id))
        },
        gone: { code: "engagement_not_found", toast: ENGAGEMENT_GONE_TOAST },
      }}
    >
      {(form) => <EngagementJournalFormBody engagement={engagement} {...form} />}
    </RecordFormShell>
  )
}

interface BodyProps extends RecordFormRender<EngagementJournalFormState> {
  engagement: EngagementJournalFormData
}

function EngagementJournalFormBody({ engagement, state, formAction, pending }: BodyProps) {
  const formId = useId()
  const handleSubmit = useFormActionSubmit(formAction)
  const { role, contract, period, daysPerWeek, workMode, onSiteDays } = engagement
  const { exitRole, endMonth, details } = engagement.journalFields
  // La fin d'une mission freelance vient de ses phases : le champ n'existe pas.
  const hasEndMonth = engagementHasEndMonth(contract)
  const [endMonthValue, setEndMonthValue] = useState(endMonth ? toMonthValue(endMonth) : "")
  // Le gabarit ne se pose que sur un journal sans bilan : un bilan vidé est stocké nul et rouvre sur le gabarit.
  const [bilan, setBilan] = useState(details ?? ENGAGEMENT_DETAILS_TEMPLATE)

  return (
    <FormPage
      title={`${LABELS.journal} de ${engagementSubject(engagement)}`}
      cancelHref={engagementPagePath(engagement.id)}
      pending={pending}
      onSubmit={handleSubmit}
      main={
        <>
          <RecordVersionField record={engagement} />
          <DetailsCard
            formId={formId}
            title={LABELS.details}
            value={bilan}
            onChange={setBilan}
            errors={state.errors.details}
          />
        </>
      }
      aside={
        // Repris de l'opportunité et de ses phases, en lecture : une donnée ne se saisit qu'à un endroit.
        <FormCard
          title={LABELS.engagement}
          description="Les champs grisés viennent de l'opportunité."
          columns={2}
        >
          <ReadOnlyField
            id={`${formId}-role`}
            label={OPPORTUNITY_FIELD_LABELS.role}
            value={role ?? NONE_LABEL}
          />
          <FieldInput
            id={`${formId}-exitRole`}
            name="exitRole"
            label={LABELS.exitRole}
            defaultValue={exitRole ?? ""}
            errors={state.errors.exitRole}
          />
          <ReadOnlyField
            id={`${formId}-startMonth`}
            label={OPPORTUNITY_FIELD_LABELS.startMonth}
            value={formatStartMonth(period.start) ?? NONE_LABEL}
          />
          {hasEndMonth ? (
            <MonthField
              id={`${formId}-endMonth`}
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
              value={formatStartMonth(period.end) ?? NONE_LABEL}
            />
          )}
          <ReadOnlyField
            id={`${formId}-contract`}
            label={OPPORTUNITY_FIELD_LABELS.contract}
            value={contract === null ? NONE_LABEL : CONTRACT_STATUS_LABELS[contract]}
          />
          <ReadOnlyField
            id={`${formId}-workMode`}
            label={OPPORTUNITY_FIELD_LABELS.workMode}
            value={workMode === null ? NONE_LABEL : WORK_MODE_LABELS[workMode]}
          />
          <ReadOnlyField
            id={`${formId}-daysPerWeek`}
            label={OPPORTUNITY_FIELD_LABELS.daysPerWeek}
            value={formatDays(daysPerWeek) ?? NONE_LABEL}
          />
          <ReadOnlyField
            id={`${formId}-onSiteDays`}
            label={OPPORTUNITY_FIELD_LABELS.onSiteDays}
            value={formatDays(onSiteDays) ?? NONE_LABEL}
          />
        </FormCard>
      }
    />
  )
}
