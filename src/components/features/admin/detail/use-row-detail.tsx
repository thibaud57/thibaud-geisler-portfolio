import { useSearchParams } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"

import { DetailDialog, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { usePublishPageRecord } from "@/components/features/admin/detail/page-record"
import { DETAIL_PARAM } from "@/lib/admin/detail-links"
import type { AssistantEntity } from "@/lib/schemas/assistant"

interface Options<T extends { id: string }> {
  rows: readonly T[]
  // À mémoïser par l'appelant : le contenu n'est reconstruit que si `build` change. `open` permet de naviguer d'une fiche à une autre sans quitter la modale, `closeThen` de la fermer puis d'ouvrir autre chose au tour suivant (le fil d'un job, qui flotte sous les modales).
  build: (
    row: T,
    open: (row: T) => void,
    closeThen: (next: () => void) => void,
  ) => DetailContent | null
  onClose?: () => void
  // `false` : carte d'une page d'édition, la fiche ouverte reste hors de l'adresse.
  inUrl?: boolean
  // L'entité que la fiche ouverte publie pour l'assistant, quand le chemin de la page ne la nomme pas seul.
  entity?: AssistantEntity
  // `false` : la ligne n'est pas une fiche de la base, son identifiant ne part pas à l'assistant qui le refuserait.
  publish?: boolean
}

// Fiches empilées par `open` : la fermeture les dépile d'un coup.
function detailDepth(): number {
  const state: unknown = window.history.state
  return typeof state === "object" &&
    state !== null &&
    "detailDepth" in state &&
    typeof state.detailDepth === "number"
    ? state.detailDepth
    : 0
}

function urlWithDetail(id: string | null): string {
  const url = new URL(window.location.href)
  if (id === null) url.searchParams.delete(DETAIL_PARAM)
  else url.searchParams.set(DETAIL_PARAM, id)
  return `${url.pathname}${url.search}${url.hash}`
}

// Jamais `history.state` recopié : Next ne synchronise `useSearchParams` que sur un état sans ses marqueurs.
function removeDetailFromUrl(): void {
  window.history.replaceState({ detailDepth: 0 }, "", urlWithDetail(null))
}

// Radix garde pointer-events: none sur le body pendant la fermeture d'un dialog : ce qui s'ouvre après lui attend le tour suivant.
export function afterDialogClose(next: () => void): void {
  window.setTimeout(next, 0)
}

// Le retour est asynchrone : la modale reste ouverte jusqu'au popstate, un second rejet ne doit pas relancer `go`.
let unwinding = false

function removeDetailAfterTraversal(): void {
  unwinding = false
  if (new URLSearchParams(window.location.search).has(DETAIL_PARAM)) removeDetailFromUrl()
}

export function useRowDetail<T extends { id: string }>({
  rows,
  build,
  onClose,
  inUrl = true,
  entity,
  publish = true,
}: Options<T>) {
  const searchParams = useSearchParams()
  const [localId, setLocalId] = useState<string | null>(null)
  const selectedId = inUrl ? searchParams.get(DETAIL_PARAM) : localId

  const selected = useMemo(
    () => rows.find((row) => row.id === selectedId) ?? null,
    [rows, selectedId],
  )

  // Ligne disparue après une revalidation : l'id est lâché pour qu'une réapparition ne rouvre pas le détail.
  if (!inUrl && localId !== null && selected === null) setLocalId(null)

  // Seulement la fiche que cette table montrait : un autre `?detail=` peut viser une table voisine.
  const shownIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!inUrl) return
    if (selected) {
      shownIdRef.current = selected.id
      return
    }
    if (shownIdRef.current === null) return
    if (shownIdRef.current === selectedId) removeDetailFromUrl()
    shownIdRef.current = null
    // Le retour du navigateur ferme la fiche sans passer par `handleOpenChange`.
    onClose?.()
  }, [inUrl, selected, selectedId, onClose])

  // Chaque ouverture, celle de `?detail=` comprise, nomme la fiche consultée sur la page ; elle le reste après la fermeture
  const pageRecord = usePublishPageRecord()
  const publishedIdRef = useRef<string | null>(null)
  const openId = selected?.id ?? null
  useEffect(() => {
    if (!publish || openId === null) return
    publishedIdRef.current = openId
    pageRecord.publish(openId, entity)
  }, [publish, openId, entity, pageRecord])

  // Fiche publiée dont la ligne disparaît (supprimée depuis sa vue détail, revalidée) : la page ne la consulte plus
  useEffect(() => {
    const publishedId = publishedIdRef.current
    if (publishedId === null || rows.some((row) => row.id === publishedId)) return
    publishedIdRef.current = null
    pageRecord.forget(publishedId)
  }, [rows, pageRecord])

  const open = useCallback(
    (row: T) => {
      if (!inUrl) {
        setLocalId(row.id)
        return
      }
      if (new URLSearchParams(window.location.search).get(DETAIL_PARAM) === row.id) return
      window.history.pushState({ detailDepth: detailDepth() + 1 }, "", urlWithDetail(row.id))
    },
    [inUrl],
  )

  // Arrivée par un lien `?detail=`, l'entrée d'origine porte encore une fiche : elle perd le paramètre au retour.
  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (isOpen || unwinding) return
      if (!inUrl) setLocalId(null)
      else {
        const depth = detailDepth()
        if (depth > 0) {
          unwinding = true
          window.addEventListener("popstate", removeDetailAfterTraversal, { once: true })
          window.history.go(-depth)
        } else removeDetailFromUrl()
      }
      onClose?.()
    },
    [inUrl, onClose],
  )

  // Sans remonter l'historique : ce retour asynchrone croiserait la navigation qui suit.
  const closeThen = useCallback(
    (next: () => void) => {
      if (inUrl) removeDetailFromUrl()
      else setLocalId(null)
      onClose?.()
      afterDialogClose(next)
    },
    [inUrl, onClose],
  )

  // Rouvre une fiche derrière le formulaire qui se ferme.
  const openAfterClose = useCallback(
    (row: T) => {
      afterDialogClose(() => {
        open(row)
      })
    },
    [open],
  )

  const detail = useMemo(
    () => (selected ? build(selected, open, closeThen) : null),
    [selected, build, open, closeThen],
  )

  const dialog: ReactNode = (
    <DetailDialog detail={detail} onOpenChange={handleOpenChange} closeThen={closeThen} />
  )

  return { open, openAfterClose, dialog, closeThen }
}
