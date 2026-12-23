import type { ComponentProps } from "react"

import type { TableRow } from "@/components/ui/table"

// Une cellule qui porte cet attribut n'ouvre pas la ligne, même hors de ses boutons (son padding).
export const ROW_ACTIONS_ATTRIBUTE = "data-row-actions"

type ClickableRowProps = Pick<
  ComponentProps<typeof TableRow>,
  "tabIndex" | "aria-label" | "onClick" | "onKeyDown"
>

interface Options<T> {
  onRowClick?: (row: T) => void
  // Nom qui identifie la ligne : l'arrêt clavier que crée tabIndex l'annonce au lecteur d'écran.
  rowLabel?: (row: T) => string
  // Libellé entier, quand le clic fait autre chose qu'ouvrir un détail.
  rowAriaLabel?: (row: T) => string | undefined
}

// Un clic dans un contrôle interactif de la ligne ne doit pas ouvrir son détail : ses propres
// boutons et liens gèrent déjà le leur.
function isInteractiveClickTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(`button, a, [role='button'], [${ROW_ACTIONS_ATTRIBUTE}]`) !== null
  )
}

// role="row" reste natif : chaque ligne imbrique de vrais contrôles (lien, bouton, tooltip),
// interdits dans un role="button". aria-label annonce l'action pour l'arrêt clavier que crée
// tabIndex, à défaut d'un rôle qui le ferait lui-même.
export function clickableRowProps<T>(
  row: T,
  { onRowClick, rowLabel, rowAriaLabel }: Options<T>,
): ClickableRowProps {
  if (!onRowClick) return {}
  const detailLabel = rowLabel ? `Voir le détail : ${rowLabel(row)}` : undefined
  return {
    tabIndex: 0,
    "aria-label": rowAriaLabel?.(row) ?? detailLabel,
    onClick: (event) => {
      // React fait bulle un portail (AlertDialog, Tooltip, Popover…) le long de l'arbre React,
      // pas du DOM : un clic dans son contenu atteint ce onClick sans jamais croiser la ligne
      // dans le DOM réel. `contains` l'exclut avant même de tester l'interactivité.
      if (!event.currentTarget.contains(event.target as Node)) return
      if (isInteractiveClickTarget(event.target)) return
      onRowClick(row)
    },
    onKeyDown: (event) => {
      if (event.target !== event.currentTarget) return
      if (event.key !== "Enter" && event.key !== " ") return
      event.preventDefault()
      onRowClick(row)
    },
  }
}
