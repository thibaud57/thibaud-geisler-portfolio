"use client"

import { useActionState, useId, useTransition } from "react"
import { RotateCcw } from "lucide-react"
import { toast } from "sonner"

import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import { dateColumnIsoDay, formatMonthYear } from "@/lib/date-time"
import { ADJUSTMENT_FIELD_LABELS, type ForecastMonth } from "@/lib/finances/forecast"
import { MONTH_NOT_ADJUSTABLE_MESSAGE } from "@/lib/finances/forecast-views"
import { MAX_WORKED_DAYS } from "@/lib/schemas/fields"
import {
  deleteForecastAdjustmentAction,
  saveForecastAdjustmentAction,
} from "@/server/actions/forecast"
import { initialForecastAdjustmentFormState } from "@/server/actions/forecast.types"

interface Props {
  month: ForecastMonth
  onClose: () => void
  onSaved: () => void
}

export function AdjustmentFormDialog({ onClose, ...form }: Props) {
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      {(onDone) => <AdjustmentForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

type FormProps = Pick<Props, "month" | "onSaved"> & { onDone: () => void }

function AdjustmentForm({ month, onSaved, onDone }: FormProps) {
  const formId = useId()
  const monthDay = dateColumnIsoDay(month.month)
  const initial = month.adjustment ?? month.suggestion
  const [state, submitAction, pending] = useActionState(
    saveForecastAdjustmentAction,
    initialForecastAdjustmentFormState,
  )
  const [restoring, startRestoring] = useTransition()

  function done() {
    onSaved()
    onDone()
  }

  useSaveFeedback(state, {
    saved: "Projection ajustée",
    onSaved: done,
    // Refus posé sur le champ caché du mois : seul un toast le montre.
    messages: { month_not_adjustable: MONTH_NOT_ADJUSTABLE_MESSAGE },
  })

  function restoreProjection() {
    startRestoring(async () => {
      const result = await deleteForecastAdjustmentAction(monthDay)
      if (!result.ok) {
        toast.error(GENERIC_ERROR_TOAST)
        return
      }
      toast.success("Projection rétablie")
      done()
    })
  }

  const handleSubmit = useFormActionSubmit(submitAction)

  return (
    <FormDialogForm
      title={`Ajuster ${formatMonthYear(month.month)}`}
      description="Ajuster les jours et le TJM de ce mois."
      pending={pending}
      submit={{ disabled: restoring }}
      onSubmit={handleSubmit}
      actions={
        month.adjustment
          ? [
              {
                key: "restore",
                label: "Revenir à la projection",
                icon: RotateCcw,
                disabled: pending || restoring,
                onClick: restoreProjection,
              },
            ]
          : []
      }
    >
      <input type="hidden" name="month" value={monthDay} />
      <NumberField
        id={`${formId}-days`}
        name="days"
        label={ADJUSTMENT_FIELD_LABELS.days}
        decimal
        min={0}
        max={MAX_WORKED_DAYS}
        step={0.5}
        placeholder="15"
        // Deux missions à plein temps projettent plus de jours qu'un mois n'en compte.
        defaultValue={initial ? Math.min(initial.days, MAX_WORKED_DAYS) : undefined}
        errors={state.errors.days}
      />
      <NumberField
        id={`${formId}-dailyRate`}
        name="dailyRate"
        label={ADJUSTMENT_FIELD_LABELS.dailyRate}
        min={1}
        step={1}
        placeholder="580"
        defaultValue={initial?.dailyRate}
        errors={state.errors.dailyRate}
      />
      <div className="sm:col-span-2">
        <NotesField
          id={`${formId}-notes`}
          label={ADJUSTMENT_FIELD_LABELS.notes}
          defaultValue={month.adjustment?.notes}
          placeholder="Une précision utile"
          errors={state.errors.notes}
        />
      </div>
    </FormDialogForm>
  )
}
