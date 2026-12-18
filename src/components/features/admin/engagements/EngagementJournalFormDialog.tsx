"use client"

import { useActionState, useId, useState, type ReactNode } from "react"

import type { EngagementJournalTarget } from "@/components/features/admin/engagements/engagement-journal-target"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { MarkdownEditorField } from "@/components/features/admin/form/MarkdownEditorField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { MonthField } from "@/components/features/admin/opportunities/MonthField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { ENGAGEMENT_GONE_TOAST } from "@/lib/admin/toasts"
import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import {
  ENGAGEMENT_FIELD_LABELS as LABELS,
  engagementHasEndMonth,
  engagementSubject,
} from "@/lib/crm/engagements"
import { toMonthValue } from "@/lib/crm/opportunities"
import { INITIAL_FORM_STATE } from "@/lib/form-state"
import { saveEngagementJournalAction } from "@/server/actions/engagements"

interface Props {
  engagement: EngagementJournalTarget
  trigger: ReactNode
}

export function EngagementJournalFormDialog({ engagement, trigger }: Props) {
  return (
    <FormDialog trigger={trigger}>
      {(onDone) => <EngagementJournalForm engagement={engagement} onDone={onDone} />}
    </FormDialog>
  )
}

function EngagementJournalForm({
  engagement,
  onDone,
}: {
  engagement: EngagementJournalTarget
  onDone: () => void
}) {
  const formId = useId()
  const { exitRole, endMonth, details } = engagement.journalFields
  // La fin d'une mission freelance vient de ses phases : le champ n'existe pas.
  const hasEndMonth = engagementHasEndMonth(engagement.contract)

  const [state, submitAction, pending] = useActionState(
    saveEngagementJournalAction.bind(null, engagement.id),
    INITIAL_FORM_STATE,
  )
  const [endMonthValue, setEndMonthValue] = useState(endMonth ? toMonthValue(endMonth) : "")
  // Le gabarit ne se pose que sur un journal sans bilan : un bilan vidé est stocké nul et rouvre sur le gabarit.
  const [bilan, setBilan] = useState(details ?? ENGAGEMENT_DETAILS_TEMPLATE)

  useSaveFeedback(state, {
    saved: "Journal mis à jour",
    onSaved: onDone,
    gone: { code: "engagement_not_found", toast: ENGAGEMENT_GONE_TOAST },
  })

  const handleSubmit = useFormActionSubmit(submitAction)

  return (
    <FormDialogForm
      title="Modifier le journal"
      description={`Modifier le bilan de l'expérience chez ${engagementSubject(engagement)}.`}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={engagement} />

      <div className={hasEndMonth ? undefined : "sm:col-span-2"}>
        <FieldInput
          id={`${formId}-exitRole`}
          name="exitRole"
          label={LABELS.exitRole}
          defaultValue={exitRole ?? ""}
          errors={state.errors.exitRole}
        />
      </div>
      {hasEndMonth ? (
        <MonthField
          id={`${formId}-endMonth`}
          name="endMonth"
          label={LABELS.endMonth}
          errors={state.errors.endMonth}
          value={endMonthValue}
          onChange={setEndMonthValue}
        />
      ) : null}
      <div className="sm:col-span-2">
        <MarkdownEditorField
          id={`${formId}-details`}
          name="details"
          label={LABELS.details}
          value={bilan}
          onChange={setBilan}
          errors={state.errors.details}
        />
      </div>
    </FormDialogForm>
  )
}
