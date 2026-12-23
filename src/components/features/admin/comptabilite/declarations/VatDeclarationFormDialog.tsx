"use client"

import { useState } from "react"

import { DeclarationForm } from "@/components/features/admin/comptabilite/declarations/DeclarationForm"
import { FormDialog } from "@/components/features/admin/form/FormDialog"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { isDeposit, typedPayableCents } from "@/lib/comptabilite/declaration-views"
import {
  DECLARATION_FIELD_LABELS as LABELS,
  VAT_DECLARATION_KIND_LABELS,
  vatEditLabel,
  vatFormTitle,
} from "@/lib/comptabilite/declarations"
import { hundredths } from "@/lib/comptabilite/invoice-form"
import { formatEuros } from "@/lib/currency"
import { dateColumnIsoDay } from "@/lib/date-time"
import { saveVatDeclarationAction } from "@/server/actions/declarations"
import type { DeclarationFormState } from "@/server/actions/declarations.types"
import type { AdminVatPeriod } from "@/server/queries/comptabilite"

interface Props {
  period: AdminVatPeriod
  open: boolean
  onOpenChange: (open: boolean) => void
}

const formDescription = (period: AdminVatPeriod): string =>
  isDeposit(period)
    ? `${vatEditLabel(period)}.`
    : `Modifier la déclaration de TVA (${VAT_DECLARATION_KIND_LABELS[period.kind]}).`

interface AmountProps {
  id: string
  period: AdminVatPeriod
  errors: DeclarationFormState["errors"]
}

// L'à reverser se lit pendant la saisie, sur une période déclarée aussi, sa collectée étant figée.
function DeductibleField({ id, period, errors }: AmountProps) {
  const [value, setValue] = useState(() => hundredths(period.deductibleCents))

  return (
    <NumberField
      id={id}
      name="deductibleCents"
      label={LABELS.deductible}
      decimal
      min={0}
      step={0.01}
      placeholder="0"
      value={value}
      onChange={(event) => {
        setValue(event.target.value)
      }}
      help={`${LABELS.payable} : ${formatEuros(typedPayableCents(value, period) / 100)}`}
      errors={errors.deductibleCents}
    />
  )
}

function DepositField({ id, period, errors }: AmountProps) {
  return (
    <NumberField
      id={id}
      name="depositCents"
      label={LABELS.deposit}
      decimal
      min={0}
      step={0.01}
      placeholder="1000"
      defaultValue={hundredths(period.depositCents)}
      errors={errors.depositCents}
    />
  )
}

export function VatDeclarationFormDialog({ period, open, onOpenChange }: Props) {
  const Amount = isDeposit(period) ? DepositField : DeductibleField

  return (
    <FormDialog open={open} onOpenChange={onOpenChange}>
      {(onDone) => (
        <DeclarationForm
          title={vatFormTitle(period)}
          description={formDescription(period)}
          action={saveVatDeclarationAction.bind(
            null,
            period.kind,
            dateColumnIsoDay(period.periodStart),
          )}
          record={period.record}
          dueOn={period.dueOn}
          amountField={(id, errors) => <Amount id={id} period={period} errors={errors} />}
          onDone={onDone}
        />
      )}
    </FormDialog>
  )
}
