"use client"

import { useActionState, useId, useState } from "react"
import { Plus } from "lucide-react"

import { DateField } from "@/components/features/admin/form/DateField"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { RadioField } from "@/components/features/admin/form/RadioField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import {
  ACCOUNTING_RATE_FIELD_LABELS as LABELS,
  WITH_ACRE_LABELS,
} from "@/lib/comptabilite/accounting-rates"
import { dateOnlyToLocal, formatDateOnly } from "@/lib/date-time"
import { hundredths } from "@/lib/schemas/fields"
import {
  createAccountingRateAction,
  updateAccountingRateAction,
} from "@/server/actions/accounting-rates"
import { initialAccountingRateFormState } from "@/server/actions/accounting-rates.types"
import type { AdminAccountingRate } from "@/server/queries/comptabilite"

const WITH_ACRE_VALUES = ["false", "true"] as const

interface Props {
  // null : création.
  rate: AdminAccountingRate | null
}

export function AccountingRateFormDialog({ rate }: Props) {
  return (
    <FormDialog
      trigger={
        rate ? (
          <EditRowButton label={`Modifier ${formatDateOnly(rate.validFrom)}`} />
        ) : (
          <Button type="button" variant="outline" size="sm">
            <Plus aria-hidden data-icon="inline-start" />
            <CompactLabel>Nouveau taux</CompactLabel>
          </Button>
        )
      }
    >
      {(onDone) => <AccountingRateForm rate={rate} onDone={onDone} />}
    </FormDialog>
  )
}

function AccountingRateForm({ rate, onDone }: Props & { onDone: () => void }) {
  const formId = useId()
  const [state, formAction, pending] = useActionState(
    rate ? updateAccountingRateAction : createAccountingRateAction,
    initialAccountingRateFormState,
  )
  const handleSubmit = useFormActionSubmit(formAction)
  const [validFrom, setValidFrom] = useState<Date | undefined>(
    rate ? dateOnlyToLocal(rate.validFrom) : undefined,
  )
  const [withAcre, setWithAcre] = useState<`${boolean}`>(rate?.withAcre ? "true" : "false")

  useSaveFeedback(state, {
    saved: rate ? "Taux mis à jour" : "Taux créé",
    onSaved: onDone,
    messages: { publisher_not_found: "La société de l'éditeur est introuvable" },
    gone: { code: "accounting_rate_not_found", toast: "Ce taux a été supprimé" },
  })

  return (
    <FormDialogForm
      title={rate ? `Modifier ${formatDateOnly(rate.validFrom)}` : "Nouveau taux"}
      description={
        rate
          ? "Modifier les informations de ce taux."
          : "Ajouter les taux applicables à partir d'une date."
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      {rate ? <input type="hidden" name="id" value={rate.id} /> : null}
      <RecordVersionField record={rate} />

      <DateField
        id={`${formId}-validFrom`}
        name="validFrom"
        label={LABELS.validFrom}
        value={validFrom}
        onChange={setValidFrom}
        errors={state.errors.validFrom}
        required
      />

      <RadioField
        id={`${formId}-withAcre`}
        name="withAcre"
        label={LABELS.withAcre}
        options={WITH_ACRE_VALUES}
        labels={WITH_ACRE_LABELS}
        value={withAcre}
        onValueChange={setWithAcre}
        errors={state.errors.withAcre}
      />

      <NumberField
        id={`${formId}-contributionRate`}
        name="contributionRateBp"
        label={LABELS.contributionRate}
        decimal
        min={0}
        max={100}
        defaultValue={rate ? rate.contributionRateBp / 100 : undefined}
        errors={state.errors.contributionRateBp}
      />

      <NumberField
        id={`${formId}-taxProvisionRate`}
        name="taxProvisionRateBp"
        label={LABELS.taxProvisionRate}
        decimal
        min={0}
        max={100}
        defaultValue={rate ? rate.taxProvisionRateBp / 100 : undefined}
        errors={state.errors.taxProvisionRateBp}
      />

      <NumberField
        id={`${formId}-microCeiling`}
        name="microCeilingCents"
        label={LABELS.microCeiling}
        min={1}
        defaultValue={hundredths(rate?.microCeilingCents ?? null)}
        errors={state.errors.microCeilingCents}
      />
    </FormDialogForm>
  )
}
