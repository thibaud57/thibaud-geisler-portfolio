"use client"

import { useActionState, useId, useMemo, useState } from "react"
import { WandSparkles } from "lucide-react"

import { describedBy } from "@/components/features/admin/form/field-aria"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { MarkdownEditorField } from "@/components/features/admin/form/MarkdownEditorField"
import { MultiSelectCombobox } from "@/components/features/admin/form/MultiSelectCombobox"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { OptionalDateField } from "@/components/features/admin/form/OptionalDateField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import { MonthField } from "@/components/features/admin/opportunities/MonthField"
import { Button } from "@/components/ui/button"
import { FormField } from "@/components/ui/form-field"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { toMonthValue } from "@/lib/crm/opportunities"
import { dateOnlyToLocal, formatMonthYear, zonedToday } from "@/lib/date-time"
import type { ActivityReportId, MissionPhaseId, OpportunityId, PersonId } from "@/lib/ids"
import {
  ACTIVITY_REPORT_TEMPLATE,
  prefillActivityReportContent,
} from "@/lib/missions/activity-report-content"
import { ACTIVITY_REPORT_FIELD_LABELS as LABELS } from "@/lib/missions/activity-reports"
import { coversMonth, proposedPhaseForMonth } from "@/lib/missions/phases"
import type { WorkstreamPeriodItems } from "@/lib/missions/workstreams"
import { START_MONTH_PATTERN, startMonthToDate } from "@/lib/schemas/opportunity"
import {
  createActivityReportAction,
  updateActivityReportAction,
} from "@/server/actions/activity-reports"
import { initialActivityReportFormState } from "@/server/actions/activity-reports.types"
import type { ClientMission } from "@/server/queries/missions"

const NO_PHASE_HELP = "Aucune phase ne couvre ce mois"

interface Props {
  opportunityId: OpportunityId
  clientName: string
  // null : création.
  report: ClientMission["activityReports"][number] | null
  phases: ClientMission["phases"]
  candidates: readonly { id: PersonId; name: string; companyName: string | null }[]
  // Destinataires du CRA précédent, proposés à la création.
  previousRecipientIds: readonly PersonId[]
  periodItems: readonly WorkstreamPeriodItems[]
  open: boolean
  onOpenChange: (open: boolean) => void
  // Appelé après une modification enregistrée seulement : l'action de création ne rend pas l'id.
  onSaved?: (id: ActivityReportId) => void
}

const monthOf = (value: string): Date | null =>
  START_MONTH_PATTERN.test(value) ? startMonthToDate(value) : null

const phasesCovering = (phases: Props["phases"], month: Date | null): Props["phases"] =>
  month ? phases.filter((phase) => coversMonth(phase, month)) : []

const proposedPhaseId = (phases: Props["phases"], month: Date | null): MissionPhaseId | null =>
  month ? (proposedPhaseForMonth(phasesCovering(phases, month), month)?.id ?? null) : null

export function ActivityReportFormDialog({ open, onOpenChange, ...form }: Props) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange}>
      {(onDone) => <ActivityReportForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function ActivityReportForm({
  opportunityId,
  clientName,
  report,
  phases,
  candidates,
  previousRecipientIds,
  periodItems,
  onSaved,
  onDone,
}: Omit<Props, "open" | "onOpenChange"> & { onDone: () => void }) {
  const formId = useId()
  const recipientsId = `${formId}-recipientIds`
  const contentId = `${formId}-content`
  const formAction = report
    ? updateActivityReportAction.bind(null, report.id)
    : createActivityReportAction.bind(null, opportunityId)
  const [state, submitAction, pending] = useActionState(formAction, initialActivityReportFormState)
  const handleSubmit = useFormActionSubmit(submitAction)

  const [month, setMonth] = useState(report ? toMonthValue(report.month) : "")
  const [phaseId, setPhaseId] = useState<MissionPhaseId | null>(report?.phaseId ?? null)
  const [sentAt, setSentAt] = useState<Date | undefined>(
    report?.sentAt ? dateOnlyToLocal(report.sentAt) : undefined,
  )
  const [recipientIds, setRecipientIds] = useState<readonly PersonId[]>(
    report ? report.recipients.map((recipient) => recipient.id) : previousRecipientIds,
  )
  const [content, setContent] = useState(report ? (report.content ?? "") : ACTIVITY_REPORT_TEMPLATE)
  const [editorKey, setEditorKey] = useState(0)

  const monthDate = useMemo(() => monthOf(month), [month])
  const coveringPhases = useMemo(() => phasesCovering(phases, monthDate), [phases, monthDate])
  const phaseLabels = useMemo(
    () => Object.fromEntries(coveringPhases.map((phase) => [phase.id, phase.label])),
    [coveringPhases],
  )
  const recipientOptions = useMemo(
    () =>
      candidates.map((candidate) => ({
        value: candidate.id,
        label: candidate.name,
        hint: candidate.companyName ?? undefined,
      })),
    [candidates],
  )

  function changeMonth(next: string) {
    setMonth(next)
    setPhaseId(proposedPhaseId(phases, monthOf(next)))
  }

  function prefillFromWorkstreams() {
    if (!monthDate) return
    setContent(
      prefillActivityReportContent(content, {
        month: monthDate,
        today: zonedToday(new Date()),
        workstreams: periodItems,
      }),
    )
    setEditorKey((key) => key + 1)
  }

  useSaveFeedback(state, {
    saved: report ? "CRA mis à jour" : "CRA créé",
    onSaved: () => {
      onDone()
      // `gone` appelle aussi ce rappel : seul un succès rouvre le détail.
      if (report && state.ok === true) onSaved?.(report.id)
    },
    messages: { opportunity_not_accepted: "Cette opportunité n'est plus acceptée" },
    // La création passe par la même erreur pour une mission disparue.
    gone: {
      code: "activity_report_not_found",
      toast: report ? "Ce CRA a été supprimé" : "Cette mission n'existe plus",
    },
  })

  return (
    <FormDialogForm
      title={report ? `Modifier le CRA de ${formatMonthYear(report.month)}` : "Nouveau CRA"}
      description={
        report ? "Modifier les informations de ce CRA." : `Créer le CRA du mois pour ${clientName}.`
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={report} />

      <MonthField
        id={`${formId}-month`}
        name="month"
        label={LABELS.month}
        errors={state.errors.month}
        value={month}
        onChange={changeMonth}
      />
      <SelectField
        id={`${formId}-phaseId`}
        name="phaseId"
        label={LABELS.phaseId}
        options={coveringPhases.map((phase) => phase.id)}
        labels={phaseLabels}
        value={phaseId}
        onValueChange={setPhaseId}
        placeholder="Choisir une phase"
        help={monthDate && coveringPhases.length === 0 ? NO_PHASE_HELP : undefined}
        errors={state.errors.phaseId}
      />
      <NumberField
        id={`${formId}-workedDays`}
        name="workedDays"
        label={LABELS.workedDays}
        decimal
        min={0}
        step={0.5}
        defaultValue={report?.workedDays}
        placeholder="12"
        errors={state.errors.workedDays}
      />
      <OptionalDateField
        id={`${formId}-sentAt`}
        name="sentAt"
        label={LABELS.sentAt}
        value={sentAt}
        onChange={setSentAt}
        placeholder="Choisir une date"
        errors={state.errors.sentAt}
      />
      <div className="sm:col-span-2">
        <FormField id={recipientsId} label={LABELS.recipientIds} errors={state.errors.recipientIds}>
          <MultiSelectCombobox
            id={recipientsId}
            name="recipientIds"
            options={recipientOptions}
            selected={recipientIds}
            onChange={setRecipientIds}
            placeholder="Ajouter"
            searchPlaceholder="Rechercher…"
            emptyMessage="Aucune personne ne correspond."
            ariaInvalid={!!state.errors.recipientIds?.length}
            ariaDescribedby={describedBy(recipientsId, undefined)}
          />
        </FormField>
      </div>
      <div className="flex flex-col gap-2 sm:col-span-2">
        <MarkdownEditorField
          id={contentId}
          name="content"
          label={LABELS.content}
          value={content}
          onChange={setContent}
          editorKey={editorKey}
          errors={state.errors.content}
        />
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!monthDate}
            onClick={prefillFromWorkstreams}
          >
            <WandSparkles aria-hidden data-icon="inline-start" />
            Pré-remplir depuis les chantiers
          </Button>
        </div>
      </div>
    </FormDialogForm>
  )
}
