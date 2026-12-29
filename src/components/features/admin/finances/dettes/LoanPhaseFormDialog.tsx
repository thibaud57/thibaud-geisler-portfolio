"use client"

import { useActionState, useId, useState } from "react"

import { DateField } from "@/components/features/admin/form/DateField"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { OptionalDateField } from "@/components/features/admin/form/OptionalDateField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import type { LoanPhaseNature } from "@/generated/prisma/client"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { dateOnlyToLocal } from "@/lib/date-time"
import {
  LOAN_FIELD_LABELS as LABELS,
  LOAN_PHASE_NATURE_ICONS,
  LOAN_PHASE_NATURE_LABELS,
  LOAN_PHASE_NATURES,
} from "@/lib/finances/loans"
import { hundredths } from "@/lib/schemas/fields"
import { saveLoanPhaseAction } from "@/server/actions/loans"
import { initialLoanPhaseFormState } from "@/server/actions/loans.types"
import type { AdminLoan } from "@/server/queries/finances"

interface Props {
  loan: AdminLoan
  // null : création.
  phase: AdminLoan["phases"][number] | null
  onClose: () => void
  onSaved: () => void
}

export function LoanPhaseFormDialog({ onClose, ...form }: Props) {
  return (
    <FormDialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      {(onDone) => <LoanPhaseForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

type FormProps = Omit<Props, "onClose"> & { onDone: () => void }

function LoanPhaseForm({ loan, phase, onSaved, onDone }: FormProps) {
  const formId = useId()
  const [nature, setNature] = useState<LoanPhaseNature>(phase?.nature ?? "AMORTISSEMENT")
  const [startsOn, setStartsOn] = useState(() =>
    phase ? dateOnlyToLocal(phase.startsOn) : undefined,
  )
  const [endsOn, setEndsOn] = useState(() =>
    phase?.endsOn ? dateOnlyToLocal(phase.endsOn) : undefined,
  )
  // Gardés à part : repasser d'une suspension à un amortissement retrouve la saisie.
  const [rate, setRate] = useState(() => hundredths(phase?.rateBp ?? null))
  const [payment, setPayment] = useState(() => hundredths(phase?.paymentCents ?? null))
  const suspended = nature === "SUSPENSION"

  const [state, submitAction, pending] = useActionState(
    saveLoanPhaseAction.bind(null, loan.id, phase?.id ?? null),
    initialLoanPhaseFormState,
  )

  useSaveFeedback(state, {
    saved: phase ? "Phase mise à jour" : "Phase créée",
    onSaved: () => {
      onSaved()
      onDone()
    },
    gone: phase
      ? { code: "phase_not_found", toast: "Cette phase a été supprimée" }
      : { code: "loan_not_found", toast: "Ce prêt a été supprimé" },
  })

  const handleSubmit = useFormActionSubmit(submitAction)

  return (
    <FormDialogForm
      title={phase ? "Modifier la phase" : "Nouvelle phase"}
      description={loan.name}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={loan} />
      <SelectField
        id={`${formId}-nature`}
        name="nature"
        label={LABELS.phaseNature}
        options={LOAN_PHASE_NATURES}
        labels={LOAN_PHASE_NATURE_LABELS}
        icons={LOAN_PHASE_NATURE_ICONS}
        value={nature}
        onValueChange={setNature}
        help="Une suspension passe à 0 € dans Budget"
        errors={state.errors.nature}
      />
      <NumberField
        id={`${formId}-rateBp`}
        name="rateBp"
        label={LABELS.rate}
        decimal
        min={0}
        max={100}
        step={0.01}
        placeholder="1,6"
        value={suspended ? "0" : rate}
        onChange={(event) => {
          setRate(event.target.value)
        }}
        disabled={suspended}
        errors={state.errors.rateBp}
      />
      <DateField
        id={`${formId}-startsOn`}
        name="startsOn"
        label={LABELS.phaseStartsOn}
        value={startsOn}
        onChange={setStartsOn}
        required
        errors={state.errors.startsOn}
      />
      <OptionalDateField
        id={`${formId}-endsOn`}
        name="endsOn"
        label={LABELS.phaseEndsOn}
        value={endsOn}
        onChange={setEndsOn}
        errors={state.errors.endsOn}
      />
      <NumberField
        id={`${formId}-paymentCents`}
        name="paymentCents"
        label={LABELS.payment}
        decimal
        min={0}
        step={0.01}
        placeholder="650"
        value={suspended ? "0" : payment}
        onChange={(event) => {
          setPayment(event.target.value)
        }}
        disabled={suspended}
        help="Hors assurance"
        errors={state.errors.paymentCents}
      />
      <NumberField
        id={`${formId}-insuranceCents`}
        name="insuranceCents"
        label={LABELS.insurance}
        decimal
        min={0}
        step={0.01}
        placeholder="18"
        defaultValue={hundredths(phase?.insuranceCents ?? null)}
        help="Vide : pas d'assurance"
        errors={state.errors.insuranceCents}
      />
    </FormDialogForm>
  )
}
