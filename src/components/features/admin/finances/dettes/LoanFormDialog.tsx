"use client"

import { useActionState, useId, useState } from "react"

import { LoanFields, loanValueOf } from "@/components/features/admin/finances/dettes/LoanFields"
import { CreateButton } from "@/components/features/admin/form/CreateButton"
import { FormDialog, FormDialogForm } from "@/components/features/admin/form/FormDialog"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { COMPANY_GONE_TOAST } from "@/lib/admin/toasts"
import { createLoanAction, updateLoanAction } from "@/server/actions/loans"
import { initialLoanFormState } from "@/server/actions/loans.types"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminLoan } from "@/server/queries/finances"

interface Props {
  // null : création.
  loan: AdminLoan | null
  companies: readonly CompanyOption[]
  today: Date
  open?: boolean
  onOpenChange?: (open: boolean) => void
  onSaved?: () => void
}

export function LoanFormDialog({ open, onOpenChange, ...form }: Props) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      trigger={<CreateButton label="Nouveau prêt" />}
    >
      {(onDone) => <LoanForm {...form} onDone={onDone} />}
    </FormDialog>
  )
}

type FormProps = Pick<Props, "loan" | "companies" | "today" | "onSaved"> & { onDone: () => void }

function LoanForm({ loan, companies, today, onSaved, onDone }: FormProps) {
  const formId = useId()
  const [value, setValue] = useState(() => loanValueOf(loan, today))
  const [state, submitAction, pending] = useActionState(
    loan ? updateLoanAction : createLoanAction,
    initialLoanFormState,
  )

  useSaveFeedback(state, {
    saved: loan ? "Prêt mis à jour" : "Prêt créé",
    onSaved: () => {
      onSaved?.()
      onDone()
    },
    messages: { company_not_found: COMPANY_GONE_TOAST },
    gone: { code: "loan_not_found", toast: "Ce prêt a été supprimé" },
  })

  const handleSubmit = useFormActionSubmit(submitAction)

  return (
    <FormDialogForm
      title={loan ? `Modifier ${loan.name}` : "Nouveau prêt"}
      description={
        loan
          ? "Modifier ce prêt et sa situation du moment."
          : "Enregistrer un prêt et sa situation du moment."
      }
      pending={pending}
      onSubmit={handleSubmit}
    >
      <RecordVersionField record={loan} />
      {loan ? <input type="hidden" name="id" value={loan.id} /> : null}
      <LoanFields
        idPrefix={formId}
        loan={loan}
        companies={companies}
        today={today}
        value={value}
        onChange={setValue}
        errors={state.errors}
      />
    </FormDialogForm>
  )
}
