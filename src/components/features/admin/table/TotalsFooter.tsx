import type { CSSProperties, ReactNode } from "react"

import { TableCell, TableFooter, TableRow } from "@/components/ui/table"

// Opaque sur toute la ligne, au fond de la ligne de groupe : les cellules collées masquent ce qui défile dessous. Le survol du
// registry est neutralisé, le pied ne se cliquant pas.
const FOOTER_ROW =
  "[--cell-bg:color-mix(in_oklab,var(--muted)_50%,var(--card))] bg-(--cell-bg) hover:bg-(--cell-bg)"

interface Props {
  columns: readonly {
    key: string
    className: string
    style: CSSProperties | undefined
  }[]
  totals: Partial<Record<string, ReactNode>>
}

export function TotalsFooter({ columns, totals }: Props) {
  return (
    <TableFooter>
      <TableRow className={FOOTER_ROW}>
        {columns.map((column, index) => (
          <TableCell key={column.key} className={column.className} style={column.style}>
            {index === 0 ? "Total" : totals[column.key]}
          </TableCell>
        ))}
      </TableRow>
    </TableFooter>
  )
}
