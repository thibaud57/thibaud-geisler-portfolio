"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"

interface SourcingSelectionValue {
  readonly selected: readonly string[]
  toggle: (id: string) => void
  /** Ne garde que les identifiants donnés : une ligne disparue de la vue ne reste pas sélectionnée. */
  retain: (ids: readonly string[]) => void
  clear: () => void
}

const SourcingSelectionContext = createContext<SourcingSelectionValue | null>(null)

export function useSourcingSelection(): SourcingSelectionValue {
  const context = useContext(SourcingSelectionContext)
  if (!context) {
    throw new Error("useSourcingSelection must be used within a SourcingSelectionProvider.")
  }
  return context
}

/** Sélection tenue hors de la table, pour que l'en-tête et la table la partagent : elle survit à la recherche, au tri et à la pagination. */
export function SourcingSelectionProvider({ children }: { children: ReactNode }) {
  // Un tableau : l'ordre de sélection est l'ordre des lancements de « Garder ».
  const [selected, setSelected] = useState<readonly string[]>([])

  // Actions à identité stable : l'Effect de la table qui appelle `retain` ne se relance pas à chaque case cochée.
  const actions = useMemo(
    () => ({
      toggle: (id: string) => {
        setSelected((current) =>
          current.includes(id) ? current.filter((member) => member !== id) : [...current, id],
        )
      },
      retain: (ids: readonly string[]) => {
        setSelected((current) => {
          const kept = current.filter((id) => ids.includes(id))
          // Même référence quand rien ne change : pas de rendu inutile.
          return kept.length === current.length ? current : kept
        })
      },
      clear: () => {
        setSelected([])
      },
    }),
    [],
  )
  const value = useMemo<SourcingSelectionValue>(
    () => ({ selected, ...actions }),
    [selected, actions],
  )

  return <SourcingSelectionContext value={value}>{children}</SourcingSelectionContext>
}
