import { startTransition, useState } from "react"
import { toast } from "sonner"

import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"
import type { DeleteState } from "@/lib/form-state"

interface Options<T, S extends string, TRefusal extends string> {
  move: (id: string, status: S) => Promise<DeleteState<TRefusal>>
  // Un toast par refus du domaine : l'échec inconnu est commun.
  errorToasts: Record<TRefusal, string>
  successToast: (item: T, status: S) => { title: string; description: string | undefined }
}

// Enregistre un glisser de `StatusBoard` ; le board prend `resyncKey` pour `key`.
export function useStatusMove<T extends { id: string }, S extends string, TRefusal extends string>({
  move,
  errorToasts,
  successToast,
}: Options<T, S, TRefusal>) {
  // Incrémenté à l'échec d'un déplacement : le board remonte et remet l'aperçu dans les colonnes de la base.
  const [resyncKey, setResyncKey] = useState(0)

  function handleMove(item: T, status: S) {
    startTransition(async () => {
      // Un rejet (réseau coupé, redéploiement) laisserait la carte dans une colonne que la base ignore : il suit le chemin d'échec.
      const result = await move(item.id, status).catch(() => null)
      if (!result?.ok) {
        setResyncKey((key) => key + 1)
        toast.error(
          result && result.message !== "unknown_error"
            ? errorToasts[result.message]
            : GENERIC_ERROR_TOAST,
        )
        return
      }
      const { title, description } = successToast(item, status)
      toast.success(title, { description })
    })
  }

  return { resyncKey, handleMove }
}
