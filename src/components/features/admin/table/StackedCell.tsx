import type { ReactNode } from "react"

import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { cn } from "@/lib/utils"

interface Props {
  primary: ReactNode
  secondary?: ReactNode
  strong?: boolean
  mono?: boolean
  // Au téléphone, où aucune infobulle ne rend le texte coupé, la seconde ligne passe à la ligne.
  wrapOnPhone?: boolean
}

export function StackedCell({
  primary,
  secondary,
  strong = false,
  mono = false,
  wrapOnPhone = false,
}: Props) {
  return (
    <div className="flex min-w-0 flex-col">
      <TruncateTooltip className={cn(strong && "font-medium")}>{primary}</TruncateTooltip>
      {secondary ? (
        <TruncateTooltip
          className={cn(
            "text-xs text-muted-foreground",
            mono && "font-mono",
            wrapOnPhone && "max-sm:wrap-break-word max-sm:whitespace-normal",
          )}
        >
          {secondary}
        </TruncateTooltip>
      ) : null}
    </div>
  )
}
