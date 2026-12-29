import type { ReactNode } from "react"
import { TriangleAlert } from "lucide-react"

/** Donnée attendue qui manque : glyphe d'alerte devant son libellé. */
export function WarningLabel({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-warning">
      <TriangleAlert aria-hidden className="size-4 shrink-0" />
      {children}
    </span>
  )
}
