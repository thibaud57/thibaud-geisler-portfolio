import { useEffect, useEffectEvent, useRef } from "react"
import { toast } from "sonner"
import { GENERIC_ERROR_TOAST, STALE_RECORD_TOAST } from "@/lib/admin/toasts"
import type { FormOutcome } from "@/lib/form-state"

export type SaveFeedbackState<M extends string> = FormOutcome<M | "unknown_error">

export interface SaveFeedbackOptions<M extends string> {
  // Omis quand l'enregistrement démonte le formulaire avant cet effet : l'action l'annonce alors elle-même.
  saved?: string
  onSaved: () => void
  messages?: Partial<Record<M | "unknown_error", string>>
  // Code `<entité>_not_found` de la fiche elle-même (pas d'un rattachement, qui reste une erreur de champ).
  gone?: { code: M; toast: string }
}

export function useSaveFeedback<M extends string>(
  state: SaveFeedbackState<M>,
  { saved, onSaved, messages, gone }: SaveFeedbackOptions<M>,
) {
  // Une page cachée par `Activity` (navigation, cacheComponents) relance ses effets quand elle revient : un état ne s'annonce qu'une fois.
  const notifiedRef = useRef<typeof state | null>(null)
  // Effect Event : seul un nouvel état rejoue le toast, ni la revalidation qui livre un nouvel objet fiche ni un `onSaved` d'identité changeante (le formulaire d'une modale reste monté pendant sa fermeture).
  const notify = useEffectEvent(() => {
    if (state.ok === null || notifiedRef.current === state) return
    notifiedRef.current = state
    if (state.ok) {
      if (saved) toast.success(saved)
      onSaved()
      return
    }
    if (state.message === null) return
    if (gone?.code === state.message) {
      toast.error(gone.toast)
      onSaved()
      return
    }
    const message: string | undefined = messages?.[state.message]
    if (message) toast.error(message)
    else if (state.message === "record_stale") toast.error(STALE_RECORD_TOAST)
    else if (state.message === "unknown_error") toast.error(GENERIC_ERROR_TOAST)
  })

  useEffect(() => {
    notify()
  }, [state])
}
