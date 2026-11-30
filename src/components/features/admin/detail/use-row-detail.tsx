import { useCallback, useMemo, useState, type ReactNode } from "react"

import { DetailDialog, type DetailContent } from "@/components/features/admin/detail/DetailDialog"

interface Options<T extends { id: string }> {
  rows: readonly T[]
  initialDetailId?: string
  // À mémoïser par l'appelant : le contenu n'est reconstruit que si `build` change. `open` permet de naviguer d'une fiche à une autre sans quitter la modale, `closeThen` de la fermer puis d'ouvrir autre chose au tour suivant (le fil d'un job, qui flotte sous les modales).
  build: (
    row: T,
    open: (row: T) => void,
    closeThen: (next: () => void) => void,
  ) => DetailContent | null
  onClose?: () => void
}

export function useRowDetail<T extends { id: string }>({
  rows,
  initialDetailId,
  build,
  onClose,
}: Options<T>) {
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    rows.some((row) => row.id === initialDetailId) ? (initialDetailId ?? null) : null,
  )

  const selected = useMemo(
    () => rows.find((row) => row.id === selectedId) ?? null,
    [rows, selectedId],
  )

  // Ligne disparue après une revalidation : l'id est lâché pour qu'une réapparition ne rouvre pas le détail.
  if (selectedId !== null && selected === null) setSelectedId(null)

  const open = useCallback((row: T) => {
    setSelectedId(row.id)
  }, [])

  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (isOpen) return
      setSelectedId(null)
      onClose?.()
    },
    [onClose],
  )

  // Radix garde pointer-events: none sur le body pendant la fermeture d'une modale : la suite s'ouvre au tour suivant.
  const closeThen = useCallback(
    (next: () => void) => {
      handleOpenChange(false)
      window.setTimeout(next, 0)
    },
    [handleOpenChange],
  )

  const detail = useMemo(
    () => (selected ? build(selected, open, closeThen) : null),
    [selected, build, open, closeThen],
  )

  const dialog: ReactNode = <DetailDialog detail={detail} onOpenChange={handleOpenChange} />

  return { open, dialog, closeThen }
}
