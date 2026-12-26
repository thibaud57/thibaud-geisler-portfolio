"use client"

import { CompanyCombobox } from "@/components/features/admin/form/CompanyCombobox"
import { DateField } from "@/components/features/admin/form/DateField"
import { FieldInput } from "@/components/features/admin/form/FieldInput"
import { NotesField } from "@/components/features/admin/form/NotesField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { SelectField } from "@/components/features/admin/form/SelectField"
import type { BankAccountKind } from "@/generated/prisma/client"
import {
  BANK_ACCOUNT_FIELD_LABELS as LABELS,
  BANK_ACCOUNT_KIND_ICONS,
  BANK_ACCOUNT_KIND_LABELS,
  BANK_ACCOUNT_KINDS,
} from "@/lib/finances/bank-accounts"
import type { BankAccountFormState } from "@/server/actions/bank-accounts.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminBankAccount } from "@/server/queries/finances"

// Ce que ses contrôles exigent ; le nom et les notes restent non contrôlés.
export interface BankAccountValue {
  readonly companyId: string | null
  readonly kind: BankAccountKind
  // Tel que saisi : la date du relevé s'en déduit.
  readonly balance: string
  // null tant qu'aucun jour n'a été choisi dans le formulaire.
  readonly chosenOn: Date | null
}

interface Props {
  idPrefix: string
  // null : création.
  account: AdminBankAccount | null
  companies: readonly CompanyOption[]
  value: BankAccountValue
  onChange: (value: BankAccountValue) => void
  // Déduite de la saisie : ce qui s'affiche est ce qui s'enregistre.
  balanceOn: Date
  errors: BankAccountFormState["errors"]
}

export function BankAccountFields({
  idPrefix,
  account,
  companies,
  value,
  onChange,
  balanceOn,
  errors,
}: Props) {
  return (
    <>
      <FieldInput
        id={`${idPrefix}-name`}
        name="name"
        label={LABELS.name}
        defaultValue={account?.name ?? ""}
        placeholder="Compte pro"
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
        nullable={false}
        errors={errors.companyId}
      />
      <div className="sm:col-span-2">
        <SelectField
          id={`${idPrefix}-kind`}
          name="kind"
          label={LABELS.kind}
          options={BANK_ACCOUNT_KINDS}
          labels={BANK_ACCOUNT_KIND_LABELS}
          icons={BANK_ACCOUNT_KIND_ICONS}
          value={value.kind}
          onValueChange={(kind) => {
            onChange({ ...value, kind })
          }}
          help="Provision : l'argent mis de côté pour l'impôt, l'URSSAF et la TVA"
          errors={errors.kind}
        />
      </div>
      <NumberField
        id={`${idPrefix}-balanceCents`}
        name="balanceCents"
        label={LABELS.balance}
        signed
        placeholder="4830,75"
        value={value.balance}
        onChange={(event) => {
          onChange({ ...value, balance: event.target.value })
        }}
        errors={errors.balanceCents}
      />
      <DateField
        id={`${idPrefix}-balanceOn`}
        name="balanceOn"
        label={LABELS.balanceOn}
        value={balanceOn}
        onChange={(chosenOn) => {
          if (chosenOn) onChange({ ...value, chosenOn })
        }}
        required
        errors={errors.balanceOn}
      />
      <div className="sm:col-span-2">
        <NotesField
          id={`${idPrefix}-notes`}
          label={LABELS.notes}
          defaultValue={account?.notes}
          placeholder="Une précision utile"
          errors={errors.notes}
        />
      </div>
    </>
  )
}
