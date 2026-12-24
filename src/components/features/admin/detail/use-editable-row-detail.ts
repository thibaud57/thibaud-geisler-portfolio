import { useCallback, useState } from "react"

import type { DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"

interface DetailHandlers<T> {
  // « Modifier » de la fiche : la modale de la ligne, qui rouvrira la fiche.
  onEdit: () => void
  open: (row: T) => void
  closeThen: (next: () => void) => void
}

type RowDetailOptions<T extends { id: string }> = Parameters<typeof useRowDetail<T>>[0]

type Options<T extends { id: string }> = Omit<RowDetailOptions<T>, "build"> & {
  // À mémoïser par l'appelant, comme le `build` de `useRowDetail`.
  build: (row: T, handlers: DetailHandlers<T>) => DetailContent | null
}

interface FormState<T> {
  // `null` : création.
  target: T | null
  fromDetail: boolean
}

/** La vue détail d'une liste avec la modale de ses lignes : sa cible, puis la fiche à rouvrir. */
export function useEditableRowDetail<T extends { id: string }>({ build, ...options }: Options<T>) {
  // Survit à la désélection : « Modifier » ferme la vue détail avant d'ouvrir le formulaire. `null` : fermé.
  const [form, setForm] = useState<FormState<T> | null>(null)

  const buildWithEdit = useCallback(
    (row: T, open: (row: T) => void, closeThen: (next: () => void) => void) =>
      build(row, {
        onEdit: () => {
          setForm({ target: row, fromDetail: true })
        },
        open,
        closeThen,
      }),
    [build],
  )
  const rowDetail = useRowDetail({ ...options, build: buildWithEdit })

  // Depuis la liste ou un bouton de création : rien à rouvrir ensuite.
  const openForm = useCallback((target: T | null) => {
    setForm({ target, fromDetail: false })
  }, [])
  const closeForm = useCallback(() => {
    setForm(null)
  }, [])

  // Après un enregistrement réussi ; `saved` manque quand la ligne n'est plus à l'écran.
  const reopenAfterSave = (saved: T | null | undefined) => {
    if (form?.fromDetail && saved) rowDetail.openAfterClose(saved)
  }

  return { ...rowDetail, form, openForm, closeForm, reopenAfterSave }
}
