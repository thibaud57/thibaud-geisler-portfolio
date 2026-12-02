import type { ReactNode } from "react"

import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { cn } from "@/lib/utils"

interface Props {
  primary: ReactNode
  secondary?: ReactNode
  strong?: boolean
  // Un slug se lit en mono, comme dans son champ.
  mono?: boolean
}

// Une donnée qui en précise une autre passe dessous plutôt que dans une colonne de plus (DESIGN.md § Références de fiche).
export function StackedCell({ primary, secondary, strong = false, mono = false }: Props) {
  return (
    <div className="flex min-w-0 flex-col">
      <TruncateTooltip className={cn(strong && "font-medium")}>{primary}</TruncateTooltip>
      {secondary ? (
        <TruncateTooltip className={cn("text-xs text-muted-foreground", mono && "font-mono")}>
          {secondary}
        </TruncateTooltip>
      ) : null}
    </div>
  )
}
