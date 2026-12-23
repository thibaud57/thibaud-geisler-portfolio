import type { ReactNode } from "react"
import { TriangleAlert } from "lucide-react"

import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"

interface Props {
  // Montant figé à la déclaration, formaté par l'appelant comme ceux de `drift`.
  children: ReactNode
  drift: { readonly declared: string; readonly current: string } | null
}

export function DriftAmount({ children, drift }: Props) {
  if (drift === null) return children
  return (
    // Alignement sur le montant : centré par `items-center`, le glyphe donnerait sa ligne de base à l'ensemble.
    <span className="inline-flex items-baseline gap-1">
      <FocusableTooltip
        label={`Déclaré : ${drift.declared}. Factures actuelles : ${drift.current}.`}
        className="self-center"
      >
        <TriangleAlert aria-hidden className="size-3.5 text-warning" />
      </FocusableTooltip>
      {children}
    </span>
  )
}
