"use client"

import { useActionState, useId } from "react"

import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import {
  DEFAULT_LEAVE_DAYS,
  DEFAULT_WORKING_DAYS,
  MAX_DAYS_PER_WEEK,
  MIN_DAYS_PER_WEEK,
  SCENARIO_FIELD_LABELS,
} from "@/lib/finances/scenarios"
import {
  createForecastScenarioAction,
  updateForecastScenarioAction,
} from "@/server/actions/forecast"
import { initialForecastScenarioFormState } from "@/server/actions/forecast.types"
import type { AdminForecastScenario } from "@/server/queries/forecast"

interface Props {
  // null : création.
  scenario: AdminForecastScenario | null
  // L'année que les scénarios chiffrent.
  year: number
}

export function ScenarioFormDialog(props: Props) {
  return (
    <FormDialog
      trigger={
        props.scenario ? (
          <EditRowButton label={`Modifier ${props.scenario.name}`} />
        ) : (
          <CreateButton label="Nouveau scénario" variant="outline" />
        )
      }
    >
      {(onDone) => <ScenarioForm {...props} onDone={onDone} />}
    </FormDialog>
  )
}

function ScenarioForm({ scenario, year, onDone }: Props & { onDone: () => void }) {
  const formId = useId()
  const [state, submitAction, pending] = useActionState(
    scenario ? updateForecastScenarioAction : createForecastScenarioAction,
    initialForecastScenarioFormState,
  )

  useSaveFeedback(state, {
    saved: scenario ? "Scénario mis à jour" : "Scénario créé",
    onSaved: onDone,
    gone: { code: "forecast_scenario_not_found", toast: "Ce scénario a été supprimé" },
  })

  const handleSubmit = useFormActionSubmit(submitAction)

  return (
    <FormDialogForm
      title={scenario ? `Modifier ${scenario.name}` : `Nouveau scénario ${year}`}
      description="Une année type, calculée depuis ces hypothèses."
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={scenario} />
      {scenario ? <input type="hidden" name="id" value={scenario.id} /> : null}
      <div className="sm:col-span-2">
        <FieldInput
          id={`${formId}-name`}
          name="name"
          label={SCENARIO_FIELD_LABELS.name}
          defaultValue={scenario?.name ?? ""}
          placeholder="Trois jours par semaine"
          errors={state.errors.name}
        />
      </div>
      <NumberField
        id={`${formId}-daysPerWeek`}
        name="daysPerWeek"
        label={SCENARIO_FIELD_LABELS.daysPerWeek}
        decimal
        min={MIN_DAYS_PER_WEEK}
        max={MAX_DAYS_PER_WEEK}
        step={0.5}
        placeholder="5"
        defaultValue={scenario?.daysPerWeek}
        errors={state.errors.daysPerWeek}
      />
      <NumberField
        id={`${formId}-dailyRate`}
        name="dailyRate"
        label={SCENARIO_FIELD_LABELS.dailyRate}
        min={1}
        step={1}
        placeholder="600"
        defaultValue={scenario?.dailyRate}
        errors={state.errors.dailyRate}
      />
      <NumberField
        id={`${formId}-workingDays`}
        name="workingDays"
        label={SCENARIO_FIELD_LABELS.workingDays}
        min={1}
        step={1}
        placeholder={String(DEFAULT_WORKING_DAYS)}
        defaultValue={scenario?.workingDays ?? DEFAULT_WORKING_DAYS}
        errors={state.errors.workingDays}
      />
      <NumberField
        id={`${formId}-leaveDays`}
        name="leaveDays"
        label={SCENARIO_FIELD_LABELS.leaveDays}
        min={0}
        step={1}
        placeholder={String(DEFAULT_LEAVE_DAYS)}
        defaultValue={scenario?.leaveDays ?? DEFAULT_LEAVE_DAYS}
        errors={state.errors.leaveDays}
      />
      <div className="sm:col-span-2">
        <NotesField
          id={`${formId}-notes`}
          label={SCENARIO_FIELD_LABELS.notes}
          defaultValue={scenario?.notes}
          placeholder="Une précision utile"
          errors={state.errors.notes}
        />
      </div>
    </FormDialogForm>
  )
}
