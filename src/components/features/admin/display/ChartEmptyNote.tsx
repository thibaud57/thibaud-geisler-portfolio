import type { ReactNode } from "react"

import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { cn } from "@/lib/utils"

interface Props {
  // Remplit la hauteur d'une card étirée par sa voisine, comme le graphique qu'il remplace.
  fill?: boolean
  children: ReactNode
}

/** Le cadre d'un graphique sans donnée, à la hauteur habituelle d'un graphique. */
export function ChartEmptyNote({ fill = false, children }: Props) {
  return (
    <div className={cn("flex", fill ? "min-h-56 flex-1" : "h-56")}>
      <EmptyNote>{children}</EmptyNote>
    </div>
  )
}
