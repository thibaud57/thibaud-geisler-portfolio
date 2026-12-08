"use client"

import { Fragment, useActionState } from "react"

import { useSaveFeedback, type SaveFeedbackOptions } from "@/hooks/use-save-feedback"
import type { FormOutcome } from "@/lib/form-state"

export interface RecordFormRender<TState> {
  state: TState
  formAction: (formData: FormData) => void
  pending: boolean
}

interface Props<TState extends FormOutcome<string>> {
  action: (state: Awaited<TState>, formData: FormData) => Promise<TState>
  initialState: Awaited<TState>
  // Fiche ouverte : `null` en création.
  record: { version: string } | null
  feedback: SaveFeedbackOptions<NonNullable<TState["message"]>>
  children: (form: RecordFormRender<Awaited<TState>>) => React.ReactNode
}

// Clé sur la version : le router.refresh() du fil recharge les champs sur les valeurs écrites par l'agent. L'état de l'action et son retour (toast, redirection) vivent au-dessus de cette clé : un enregistrement change la version, sans quoi le remontage perdrait son propre retour.
export function RecordFormShell<TState extends FormOutcome<string>>({
  action,
  initialState,
  record,
  feedback,
  children,
}: Props<TState>) {
  const [state, formAction, pending] = useActionState(action, initialState)
  useSaveFeedback(state, feedback)

  return (
    <Fragment key={record?.version ?? "new"}>{children({ state, formAction, pending })}</Fragment>
  )
}
