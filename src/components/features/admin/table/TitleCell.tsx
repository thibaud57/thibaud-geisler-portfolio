import type { ReactNode } from "react"

import { StackedCell } from "@/components/features/admin/table/StackedCell"

interface Props {
  title: string
  subtitle?: ReactNode
  mono?: boolean
  leading?: ReactNode
  // Glyphe d'état en ligne avec le nom (run d'un job), sans changer la hauteur de la ligne.
  status?: ReactNode
}

export function TitleCell({ title, subtitle, mono = false, leading, status }: Props) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {leading}
      <StackedCell
        primary={
          <>
            {status}
            {title}
          </>
        }
        secondary={subtitle}
        strong
        mono={mono}
      />
    </div>
  )
}
