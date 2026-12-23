"use client"

import { Fragment, useActionState, useLayoutEffect, useRef, useState, type RefObject } from "react"
import { toast } from "sonner"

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
  const { gone, ...shown } = feedback
  const savedRef = useRef(false)
  // Fiche disparue annoncée dès la réponse : la revalidation rend « introuvable » et démonte le formulaire avant l'effet du hook.
  const [state, formAction, pending] = useActionState(
    async (previous: Awaited<TState>, formData: FormData) => {
      const next = await action(previous, formData)
      if (next.ok) savedRef.current = true
      if (gone?.code === next.message) {
        toast.error(gone.toast)
        feedback.onSaved()
      }
      return next
    },
    initialState,
  )
  useSaveFeedback(state, shown)
  const generation = useBlankAfterSave(savedRef)

  return (
    <Fragment key={`${record?.version ?? "new"}:${generation}`}>
      {children({ state, formAction, pending })}
    </Fragment>
  )
}

// Quitter une page enregistrée la remet à neuf, sans quoi `Activity` rouvrirait la saisie envoyée ; une saisie non enregistrée reste.
function useBlankAfterSave(savedRef: RefObject<boolean>): number {
  const [generation, setGeneration] = useState(0)

  // Nettoyage joué quand la page se cache.
  useLayoutEffect(
    () => () => {
      if (!savedRef.current) return
      savedRef.current = false
      setGeneration((current) => current + 1)
    },
    [savedRef],
  )

  return generation
}
