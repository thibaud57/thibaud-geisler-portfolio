"use client"

import { useActionState, useId, useState, type ComponentProps, type ReactNode } from "react"
import { CalendarCheck } from "lucide-react"

import {
  EditableRow,
  InlineForm,
  ItemAddForm,
  ItemDate,
  ItemFields,
  ItemLine,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/display/ItemRow"
import { TitledBlock } from "@/components/features/admin/display/TitledBlock"
import { DateField } from "@/components/features/admin/form/DateField"
import { NumberField } from "@/components/features/admin/form/NumberField"
import { RecordVersionField } from "@/components/features/admin/form/RecordVersionField"
import { useFormActionSubmit } from "@/hooks/use-form-action-submit"
import { useSaveFeedback } from "@/hooks/use-save-feedback"
import { formatEuroCents } from "@/lib/currency"
import { dateOnlyToLocal, formatDateOnly } from "@/lib/date-time"
import { LOAN_FIELD_LABELS as LABELS } from "@/lib/finances/loans"
import { hundredths } from "@/lib/schemas/fields"
import { deleteLoanBalanceAction, saveLoanBalanceAction } from "@/server/actions/loans"
import {
  initialLoanBalanceFormState,
  LAST_BALANCE_MESSAGE,
  type LoanBalanceFormState,
} from "@/server/actions/loans.types"
import type { AdminLoan } from "@/server/queries/finances"

type Balance = AdminLoan["balances"][number]

interface Props {
  loan: AdminLoan
  today: Date
}

export function LoanBalancesBlock({ loan, today }: Props) {
  return (
    <TitledBlock title="Restants dus" meta="donnés par le prêteur" count={1}>
      <div className="flex min-w-0 flex-col gap-3 text-sm">
        <ul className="flex flex-col gap-1">
          {loan.balances.map((balance) => (
            <EditableRow
              key={balance.id}
              form={(onDone) => (
                <EditBalanceForm loan={loan} balance={balance} today={today} onDone={onDone} />
              )}
            >
              {(onEdit) => (
                <BalanceRow
                  loan={loan}
                  balance={balance}
                  // Le dernier restant dû se corrige, il ne se supprime pas.
                  removable={loan.balances.length > 1}
                  onEdit={onEdit}
                />
              )}
            </EditableRow>
          ))}
        </ul>
        <AddBalanceForm loan={loan} today={today} />
      </div>
    </TitledBlock>
  )
}

interface RowProps {
  loan: AdminLoan
  balance: Balance
  removable: boolean
  onEdit: () => void
}

function BalanceRow({ loan, balance, removable, onEdit }: RowProps) {
  const { deleting, remove } = useDeleteItem(
    () => deleteLoanBalanceAction(loan.id, balance.id),
    "Restant dû supprimé",
    { last_balance: LAST_BALANCE_MESSAGE },
  )
  const subject = `le restant dû du ${formatDateOnly(balance.on)}`

  return (
    <ItemLine
      leading={<CalendarCheck aria-hidden className="size-4 text-muted-foreground" />}
      end={<ItemDate date={balance.on} />}
      actions={
        removable ? (
          <RowActions
            subject={subject}
            onEdit={onEdit}
            confirmMessage="Supprimer ce restant dû ?"
            deleting={deleting}
            onDelete={remove}
          />
        ) : (
          <RowActions subject={subject} onEdit={onEdit} />
        )
      }
    >
      <span className="tabular-nums">{formatEuroCents(balance.balanceCents)}</span>
    </ItemLine>
  )
}

interface BalanceFieldsProps {
  // Ce qui distingue l'ajout, contrôlé, de la modification, préremplie.
  amount: Pick<
    ComponentProps<typeof NumberField>,
    "defaultValue" | "value" | "onChange" | "placeholder"
  >
  on: Date | undefined
  onDateChange: (on: Date | undefined) => void
  today: Date
  errors: LoanBalanceFormState["errors"]
  actions: ReactNode
}

function BalanceFields({ amount, on, onDateChange, today, errors, actions }: BalanceFieldsProps) {
  const formId = useId()

  return (
    <ItemFields
      main={
        <NumberField
          {...amount}
          id={`${formId}-balanceCents`}
          name="balanceCents"
          aria-label={LABELS.balance}
          decimal
          min={0}
          step={0.01}
          errors={errors.balanceCents}
        />
      }
      side={
        <DateField
          id={`${formId}-on`}
          name="on"
          aria-label={LABELS.balanceOn}
          value={on}
          onChange={onDateChange}
          disabled={{ after: dateOnlyToLocal(today) }}
          required
          errors={errors.on}
        />
      }
      actions={actions}
    />
  )
}

function EditBalanceForm({
  loan,
  balance,
  today,
  onDone,
}: Props & { balance: Balance; onDone: () => void }) {
  const [state, formAction, pending] = useActionState(
    saveLoanBalanceAction.bind(null, loan.id, balance.id),
    initialLoanBalanceFormState,
  )
  // `<form action>` réinitialiserait les champs après une erreur de validation.
  const handleSubmit = useFormActionSubmit(formAction)
  const [on, setOn] = useState<Date | undefined>(() => dateOnlyToLocal(balance.on))

  useSaveFeedback(state, {
    saved: "Restant dû mis à jour",
    onSaved: onDone,
    gone: { code: "balance_not_found", toast: "Ce restant dû a été supprimé" },
  })

  return (
    <InlineForm onSubmit={handleSubmit} pending={pending} onCancel={onDone}>
      {(actions) => (
        <>
          <RecordVersionField record={loan} />
          <BalanceFields
            amount={{ defaultValue: hundredths(balance.balanceCents) }}
            on={on}
            onDateChange={setOn}
            today={today}
            errors={state.errors}
            actions={actions}
          />
        </>
      )}
    </InlineForm>
  )
}

function AddBalanceForm({ loan, today }: Props) {
  const [state, formAction, pending] = useActionState(
    saveLoanBalanceAction.bind(null, loan.id, null),
    initialLoanBalanceFormState,
  )
  const handleSubmit = useFormActionSubmit(formAction)
  // Contrôlés : sans reset du formulaire, la saisie ne se vide qu'une fois le restant dû enregistré.
  const [amount, setAmount] = useState("")
  const [on, setOn] = useState<Date | undefined>(() => dateOnlyToLocal(today))

  useSaveFeedback(state, {
    saved: "Restant dû ajouté",
    onSaved: () => {
      setAmount("")
      setOn(dateOnlyToLocal(today))
    },
    gone: { code: "loan_not_found", toast: "Ce prêt a été supprimé" },
  })

  return (
    <ItemAddForm onSubmit={handleSubmit} pending={pending} submitLabel="Ajouter le restant dû">
      {(action) => (
        <BalanceFields
          amount={{
            placeholder: LABELS.balance,
            value: amount,
            onChange: (event) => {
              setAmount(event.target.value)
            },
          }}
          on={on}
          onDateChange={setOn}
          today={today}
          errors={state.errors}
          actions={action}
        />
      )}
    </ItemAddForm>
  )
}
