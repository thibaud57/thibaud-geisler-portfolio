import type { ReactNode } from "react"

import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { cn } from "@/lib/utils"

interface Props {
  primary: ReactNode
  secondary?: ReactNode
  strong?: boolean
  mono?: boolean
  // "phone" : au téléphone, où aucune infobulle ne rend le texte coupé, la seconde ligne passe à la ligne.
  // "always" : les deux passent à la ligne au lieu de se tronquer. Sans infobulle à elles, un contenu garde la sienne.
  wrap?: "phone" | "always"
}

export function StackedCell({ primary, secondary, strong = false, mono = false, wrap }: Props) {
  const Line = wrap === "always" ? "span" : TruncateTooltip
  // La cellule de table interdit le retour à la ligne : une ligne qui passe à la ligne le rétablit.
  const wrapping = wrap === "always" && "whitespace-normal"
  return (
    <div className="flex min-w-0 flex-col">
      <Line className={cn(strong && "font-medium", wrapping)}>{primary}</Line>
      {secondary ? (
        <Line
          className={cn(
            "text-xs text-muted-foreground",
            mono && "font-mono",
            wrap === "phone" && "max-sm:wrap-break-word max-sm:whitespace-normal",
            wrapping,
          )}
        >
          {secondary}
        </Line>
      ) : null}
    </div>
  )
}
