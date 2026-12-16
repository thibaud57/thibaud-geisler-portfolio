import type { ReactNode } from "react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface Props {
  /** Nom accessible du wrapper et texte de l'infobulle. */
  label: string
  className?: string
  // Faux dans un lien : le lien porte déjà le focus, le glyphe ne garde que l'infobulle au survol.
  focusable?: boolean
  children: ReactNode
}

/** Un glyphe ou un bouton désactivé ne reçoit aucun événement : le wrapper focusable porte l'infobulle. */
export function FocusableTooltip({ label, className, focusable = true, children }: Props) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          role="img"
          aria-label={label}
          tabIndex={focusable ? 0 : undefined}
          className={cn(
            "inline-flex rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            className,
          )}
        >
          {children}
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
