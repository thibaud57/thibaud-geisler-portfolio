"use client"

import { useActionState, useId, useState, type ReactNode } from "react"

import {
  ExpenseFields,
  type ExpenseValue,
} from "@/components/features/admin/finances/budget/ExpenseFields"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import type { ExpenseUsage } from "@/generated/prisma/client"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { dateOnlyToLocal } from "@/lib/date-time"
import { hundredths } from "@/lib/schemas/fields"
import { createExpenseAction, updateExpenseAction } from "@/server/actions/expenses"
import { initialExpenseFormState } from "@/server/actions/expenses.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminExpense } from "@/server/queries/finances"

type Target =
  | { readonly expense: AdminExpense; readonly defaultUsage?: never }
  // null : création, à l'usage de la vue.
  | { readonly expense: null; readonly defaultUsage: ExpenseUsage }

type Props = Target & {
  companies: readonly CompanyOption[]
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: ReactNode
}

export function ExpenseFormDialog({
  open,
  onOpenChange,
  // Défaut posé ici : un élément rendu par un Server Component ne porte pas sûrement le déclencheur Radix.
  trigger = <CreateButton label="Nouvelle dépense" />,
  ...form
}: Props) {
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} trigger={trigger}>
      {(onDone) => <ExpenseForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

function initialValue({ expense, defaultUsage }: Target): ExpenseValue {
  if (expense === null) {
    return {
      companyId: null,
      usage: defaultUsage,
      category: "LOGEMENT",
      frequency: "MENSUEL",
      amount: "",
      firstChargeOn: undefined,
      endsOn: undefined,
    }
  }
  return {
    companyId: expense.company?.id ?? null,
    usage: expense.usage,
    category: expense.category,
    frequency: expense.frequency,
    amount: hundredths(expense.amountCents),
    firstChargeOn: expense.firstChargeOn ? dateOnlyToLocal(expense.firstChargeOn) : undefined,
    endsOn: expense.endsOn ? dateOnlyToLocal(expense.endsOn) : undefined,
  }
}

type FormProps = Target & Pick<Props, "companies"> & { onDone: () => void }

function ExpenseForm({ companies, onDone, ...target }: FormProps) {
  const { expense } = target
  const formId = useId()
  const [value, setValue] = useState(() => initialValue(target))

  const [state, submitAction, pending] = useActionState(
    expense ? updateExpenseAction : createExpenseAction,
    initialExpenseFormState,
  )

  useSaveFeedback(state, {
    saved: expense ? "Dépense mise à jour" : "Dépense créée",
    onSaved: onDone,
    messages: { company_not_found: "Cette entreprise n'existe plus" },
    gone: { code: "expense_not_found", toast: "Cette dépense a été supprimée" },
  })

  const handleSubmit = useFormActionSubmit(submitAction)

  return (
    <FormDialogForm
      title={expense ? `Modifier ${expense.name}` : "Nouvelle dépense"}
      description={
        expense ? "Modifier cette dépense récurrente." : "Ajouter une dépense récurrente au budget."
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={expense} />
      {expense ? <input type="hidden" name="id" value={expense.id} /> : null}
      <ExpenseFields
        idPrefix={formId}
        expense={expense}
        companies={companies}
        value={value}
        onChange={setValue}
        errors={state.errors}
      />
    </FormDialogForm>
  )
}
