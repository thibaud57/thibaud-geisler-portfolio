import type { ReactNode } from "react"

import { BELOW_FORM_BAR } from "@/components/features/admin/form/FormBar"
import { cn } from "@/lib/utils"

interface Props {
  main: ReactNode
  aside: ReactNode
  // Garde la colonne de droite sous la barre au défilement. Jamais pour une colonne qui s'allonge : son bas resterait hors de l'écran.
  stickyAside?: boolean
}

export function FormColumns({ main, aside, stickyAside = false }: Props) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
      <div className="flex min-w-0 flex-col gap-4">{main}</div>
      <div
        className={cn("flex min-w-0 flex-col gap-4", stickyAside && ["lg:sticky", BELOW_FORM_BAR])}
      >
        {aside}
      </div>
    </div>
  )
}
