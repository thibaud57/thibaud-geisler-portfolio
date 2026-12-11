"use client"

import { useState, type ReactNode } from "react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import {
  clickableRowProps,
  ROW_ACTIONS_ATTRIBUTE,
} from "@/components/features/admin/table/clickable-row"
import { EmptyState, type EmptyStateContent } from "@/components/features/admin/table/EmptyState"
import { PaginationFooter } from "@/components/features/admin/table/PaginationFooter"
import { PHONE_COMPACT_BUTTONS } from "@/components/layout/admin/AdminPageShell"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { DEFAULT_PAGE_SIZE, paginate } from "@/lib/admin/pagination"
import { cn } from "@/lib/utils"

export interface TableCardColumn<T> {
  key: string
  header: string
  align?: "start" | "end"
  // Pixels, un multiple de 8 (shadcn-ui/admin.md) : minimum de la colonne, la table défile plutôt que de l'écraser.
  width?: number
  cell: (row: T) => ReactNode
  // Colonne des boutons de ligne : un clic dedans n'ouvre pas la ligne.
  rowActions?: true
}

export interface TableCardProps<T> {
  title: string
  description?: string
  action?: ReactNode
  // Singulier nu (« phase ») : PaginationFooter l'accorde d'après le nombre de lignes.
  noun: string
  columns: readonly TableCardColumn<T>[]
  rows: readonly T[]
  getRowId: (row: T) => string
  onRowClick?: (row: T) => void
  // Nom qui identifie la ligne : l'arrêt clavier que crée `onRowClick` l'annonce au lecteur d'écran.
  rowLabel?: (row: T) => string
  empty: EmptyStateContent
}

type CardTableProps<T> = Omit<TableCardProps<T>, "title" | "description" | "action"> & {
  // En-tête de la card (titre, onglets, recherche) : la pagination suit la card, hors de son cadre.
  header: ReactNode
}

// Cellules de bord à 16px, ceux de la card ; les cellules intérieures gardent leurs 8px.
function edgeClass(index: number, count: number): string {
  return cn(index === 0 && "pl-4", index === count - 1 && "pr-4")
}

export function TableCard<T>({ title, description, action, ...body }: TableCardProps<T>) {
  return (
    <CardTable
      {...body}
      header={
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
          {action ? <CardAction className={PHONE_COMPACT_BUTTONS}>{action}</CardAction> : null}
        </CardHeader>
      }
    />
  )
}

export function CardTable<T>({
  header,
  noun,
  columns,
  rows,
  getRowId,
  onRowClick,
  rowLabel,
  empty,
}: CardTableProps<T>) {
  const [page, setPage] = useState(1)
  const [rowsPerPage, setRowsPerPage] = useState<number>(DEFAULT_PAGE_SIZE)

  const { currentPage, pageCount, pageItems } = paginate(rows, page, rowsPerPage)
  // Une page devenue hors limite (ligne supprimée) se corrige pendant le rendu : un effet
  // afficherait d'abord une tranche vide.
  if (page > pageCount) setPage(pageCount)

  const showPagination = pageCount > 1 || rows.length > DEFAULT_PAGE_SIZE
  // Somme des largeurs de colonnes : en dessous, la table défile horizontalement.
  const minWidth = columns.reduce((sum, column) => sum + (column.width ?? 0), 0)

  return (
    <div className="flex flex-col gap-4">
      <Card>
        {header}
        <CardContent className="px-0">
          {rows.length === 0 ? (
            <EmptyState {...empty} bordered={false} />
          ) : (
            <Table style={minWidth > 0 ? { minWidth } : undefined}>
              <TableHeader>
                <TableRow>
                  {columns.map((column, index) => (
                    <TableHead
                      key={column.key}
                      style={column.width === undefined ? undefined : { width: column.width }}
                      className={cn(
                        column.align === "end" && "text-right",
                        edgeClass(index, columns.length),
                      )}
                    >
                      {column.rowActions ? (
                        <span className="sr-only">{column.header}</span>
                      ) : (
                        column.header
                      )}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageItems.map((row) => (
                  <TableRow
                    key={getRowId(row)}
                    {...clickableRowProps(row, { onRowClick, rowLabel })}
                    className={cn(
                      onRowClick &&
                        // Contour de focus en retrait : la table défile dans un conteneur qui rognerait un contour extérieur.
                        "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2",
                    )}
                  >
                    {columns.map((column, index) => (
                      <TableCell
                        key={column.key}
                        {...{ [ROW_ACTIONS_ATTRIBUTE]: column.rowActions ? "" : undefined }}
                        className={cn(
                          column.align === "end" && "text-right",
                          edgeClass(index, columns.length),
                        )}
                      >
                        {column.cell(row) ?? <EmptyValue />}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {showPagination ? (
        <PaginationFooter
          count={rows.length}
          noun={noun}
          currentPage={currentPage}
          pageCount={pageCount}
          onPageChange={setPage}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(next) => {
            setRowsPerPage(next)
            setPage(1)
          }}
        />
      ) : null}
    </div>
  )
}
