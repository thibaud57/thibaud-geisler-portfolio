import type { ReactNode } from "react"

import { TableCell, TableRow } from "@/components/ui/table"
import { LABEL_CLASS } from "@/lib/typography"

interface Props {
  colSpan: number
  label: ReactNode
  // Compte ou totaux du groupe (« 2 », « 3 CRA · 46 j »).
  meta: ReactNode
}

// Ligne de groupe d'une table, la même dans une liste et dans une card.
export function GroupRow({ colSpan, label, meta }: Props) {
  return (
    <TableRow>
      <TableCell colSpan={colSpan} className="bg-muted/50 px-4 py-2">
        <span className="inline-flex items-center gap-1.5 sm:sticky sm:left-4">
          <span className={LABEL_CLASS}>{label}</span>
          <span className={LABEL_CLASS}>- {meta}</span>
        </span>
      </TableCell>
    </TableRow>
  )
}
