"use client"

import { useActionState, useId, useState } from "react"

import {
  BankAccountFields,
  type BankAccountValue,
} from "@/components/features/admin/finances/tresorerie/BankAccountFields"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { COMPANY_GONE_TOAST } from "@/lib/admin/toasts"
import { dateOnlyToLocal, localToday } from "@/lib/date-time"
import { statementDay } from "@/lib/finances/bank-accounts"
import { editableEuros } from "@/lib/schemas/fields"
import { createBankAccountAction, updateBankAccountAction } from "@/server/actions/bank-accounts"
import { initialBankAccountFormState } from "@/server/actions/bank-accounts.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminBankAccount } from "@/server/queries/finances"

interface Props {
  // null : création.
  account: AdminBankAccount | null
  companies: readonly CompanyOption[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onSaved?: () => void
}

export function BankAccountFormDialog({ open, onOpenChange, ...form }: Props) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={<CreateButton label="Nouveau compte" />}
    >
      {(onDone) => <BankAccountForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function initialValue(account: AdminBankAccount | null): BankAccountValue {
  return {
    companyId: account?.company.id ?? null,
    kind: account?.kind ?? "PERSO",
    balance: editableEuros(account?.balanceCents ?? null),
    chosenOn: null,
  }
}

type FormProps = Pick<Props, "account" | "companies" | "onSaved"> & { onDone: () => void }

function BankAccountForm({ account, companies, onSaved, onDone }: FormProps) {
  const formId = useId()
  const [value, setValue] = useState(() => initialValue(account))
  const [today] = useState(() => localToday(new Date()))
  const balanceOn = statementDay({
    stored: account && {
      balanceCents: account.balanceCents,
      balanceOn: dateOnlyToLocal(account.balanceOn),
    },
    typedBalance: value.balance,
    chosenOn: value.chosenOn,
    today,
  })
  const [state, submitAction, pending] = useActionState(
    account ? updateBankAccountAction : createBankAccountAction,
    initialBankAccountFormState,
  )

  useSaveFeedback(state, {
    saved: account ? "Compte mis à jour" : "Compte créé",
    onSaved: () => {
      onSaved?.()
      onDone()
    },
    messages: { company_not_found: COMPANY_GONE_TOAST },
    gone: { code: "bank_account_not_found", toast: "Ce compte a été supprimé" },
  })

  const handleSubmit = useFormActionSubmit(submitAction)

  return (
    <FormDialogForm
      title={account ? `Modifier ${account.name}` : "Nouveau compte"}
      description={
        account
          ? "Relever son solde ou corriger ses informations."
          : "Ajouter un compte pour suivre son solde."
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={account} />
      {account ? <input type="hidden" name="id" value={account.id} /> : null}
      <BankAccountFields
        idPrefix={formId}
        account={account}
        companies={companies}
        value={value}
        onChange={setValue}
        balanceOn={balanceOn}
        errors={state.errors}
      />
    </FormDialogForm>
  )
}
