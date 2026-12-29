"use client"

import { useState } from "react"

import { CompanyCombobox } from "@/components/features/admin/form/CompanyCombobox"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { OptionalDateField } from "@/components/features/admin/form/OptionalDateField"
import { RadioField } from "@/components/features/admin/form/RadioField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import type { ExpenseCategory, ExpenseFrequency, ExpenseUsage } from "@/generated/prisma/client"
import { formatEuroCents } from "@/lib/currency"
import { localToDateOnly, zonedToday } from "@/lib/date-time"
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_ICONS,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_FIELD_LABELS as LABELS,
  EXPENSE_FREQUENCIES,
  EXPENSE_FREQUENCY_LABELS,
  EXPENSE_USAGE_ICONS,
  EXPENSE_USAGE_LABELS,
  EXPENSE_USAGES,
  monthlyCostCents,
} from "@/lib/finances/expenses"
import { typedEuroCents } from "@/lib/schemas/fields"
import type { ExpenseFormState } from "@/server/actions/expenses.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminExpense } from "@/server/queries/finances"

// Ce qui se relit pendant la saisie ou que ses contrôles exigent ; le nom et les notes restent non contrôlés.
export interface ExpenseValue {
  readonly companyId: string | null
  readonly usage: ExpenseUsage
  readonly category: ExpenseCategory
  readonly frequency: ExpenseFrequency
  readonly amount: string
  readonly firstChargeOn: Date | undefined
  readonly endsOn: Date | undefined
}

interface Props {
  idPrefix: string
  // null : création.
  expense: AdminExpense | null
  companies: readonly CompanyOption[]
  value: ExpenseValue
  onChange: (value: ExpenseValue) => void
  errors: ExpenseFormState["errors"]
}

function monthlyHelp({ amount, frequency, endsOn }: ExpenseValue, today: Date): string | undefined {
  const amountCents = typedEuroCents(amount)
  if (amountCents === null) return undefined
  const monthly = monthlyCostCents(
    {
      amountCents,
      frequency,
      endsOn: endsOn ? localToDateOnly(endsOn) : null,
    },
    today,
  )
  return monthly === null ? undefined : `${LABELS.monthly} : ${formatEuroCents(monthly)}`
}

export function ExpenseFields({ idPrefix, expense, companies, value, onChange, errors }: Props) {
  const [today] = useState(() => zonedToday(new Date()))

  return (
    <>
      <FieldInput
        id={`${idPrefix}-name`}
        name="name"
        label={LABELS.name}
        defaultValue={expense?.name ?? ""}
        placeholder="Assurance habitation"
        errors={errors.name}
      />
      <CompanyCombobox
        id={`${idPrefix}-companyId`}
        label={LABELS.company}
        options={companies}
        value={value.companyId}
        onChange={(companyId) => {
          onChange({ ...value, companyId })
        }}
        errors={errors.companyId}
      />
      <RadioField
        id={`${idPrefix}-usage`}
        name="usage"
        label={LABELS.usage}
        options={EXPENSE_USAGES}
        labels={EXPENSE_USAGE_LABELS}
        icons={EXPENSE_USAGE_ICONS}
        value={value.usage}
        onValueChange={(usage) => {
          onChange({ ...value, usage })
        }}
        errors={errors.usage}
      />
      <SelectField
        id={`${idPrefix}-category`}
        name="category"
        label={LABELS.category}
        options={EXPENSE_CATEGORIES}
        labels={EXPENSE_CATEGORY_LABELS}
        icons={EXPENSE_CATEGORY_ICONS}
        value={value.category}
        onValueChange={(category) => {
          onChange({ ...value, category })
        }}
        errors={errors.category}
      />
      <SelectField
        id={`${idPrefix}-frequency`}
        name="frequency"
        label={LABELS.frequency}
        options={EXPENSE_FREQUENCIES}
        labels={EXPENSE_FREQUENCY_LABELS}
        value={value.frequency}
        onValueChange={(frequency) => {
          onChange({ ...value, frequency })
        }}
        errors={errors.frequency}
      />
      <NumberField
        id={`${idPrefix}-amountCents`}
        name="amountCents"
        label={LABELS.amount}
        decimal
        min={0}
        step={0.01}
        placeholder="62"
        value={value.amount}
        onChange={(event) => {
          onChange({ ...value, amount: event.target.value })
        }}
        help={expense ? monthlyHelp(value, today) : undefined}
        errors={errors.amountCents}
      />
      <OptionalDateField
        id={`${idPrefix}-firstChargeOn`}
        name="firstChargeOn"
        label={LABELS.firstChargeOn}
        value={value.firstChargeOn}
        onChange={(firstChargeOn) => {
          onChange({ ...value, firstChargeOn })
        }}
        errors={errors.firstChargeOn}
      />
      <OptionalDateField
        id={`${idPrefix}-endsOn`}
        name="endsOn"
        label={LABELS.endsOn}
        value={value.endsOn}
        onChange={(endsOn) => {
          onChange({ ...value, endsOn })
        }}
        errors={errors.endsOn}
      />
      <div className="sm:col-span-2">
        <NotesField
          id={`${idPrefix}-notes`}
          label={LABELS.notes}
          defaultValue={expense?.notes}
          placeholder="Une précision utile"
          errors={errors.notes}
        />
      </div>
    </>
  )
}
