"use client"

import { useEffect, useState, type ReactNode } from "react"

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
import { ACTIONS_COLUMN_WIDTH } from "@/lib/admin/table-widths"
import { cn } from "@/lib/utils"

export interface TableCardColumn<T> {
  key: string
  header: string
  align?: "start" | "end"
  // Pixels, un multiple de 8 (shadcn-ui/admin.md) : minimum de la colonne, la table défile plutôt que de l'écraser.
  width?: number
  cell: (row: T) => ReactNode
  rowActions?: true
}

// Colonne des boutons de ligne : en-tête masqué, un clic dedans n'ouvre pas la ligne.
export function rowActionsColumn<T>(cell: (row: T) => ReactNode): TableCardColumn<T> {
  return {
    key: "actions",
    header: "Actions",
    width: ACTIONS_COLUMN_WIDTH,
    align: "end",
    rowActions: true,
    cell: (row) => <span className="inline-flex">{cell(row)}</span>,
  }
}

// Pagination pilotée par l'appelant (useFacetedSearch) : elle revient à la page 1 quand la recherche ou un filtre change.
interface CardTablePagination {
  page: number
  onPageChange: (page: number) => void
  rowsPerPage: number
  onRowsPerPageChange: (rowsPerPage: number) => void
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
  // Omise : la table garde sa propre page et son propre nombre de lignes.
  pagination?: CardTablePagination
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
  pagination,
}: CardTableProps<T>) {
  const [ownPage, setOwnPage] = useState(1)
  const [ownRowsPerPage, setOwnRowsPerPage] = useState<number>(DEFAULT_PAGE_SIZE)
  const page = pagination?.page ?? ownPage
  const setPage = pagination?.onPageChange ?? setOwnPage
  const rowsPerPage = pagination?.rowsPerPage ?? ownRowsPerPage
  const setRowsPerPage = pagination?.onRowsPerPageChange ?? setOwnRowsPerPage

  const { currentPage, pageCount, pageItems } = paginate(rows, page, rowsPerPage)
  // Page hors limite (ligne supprimée) corrigée pendant le rendu : un effet afficherait d'abord une tranche vide.
  // Pilotée, la page est au parent (état non modifiable en plein rendu) : `paginate` borne l'affichage, un effet le réaligne.
  if (!pagination && page > pageCount) setPage(pageCount)

  const controlledPage = pagination?.page
  const onControlledPageChange = pagination?.onPageChange
  useEffect(() => {
    if (controlledPage !== undefined && controlledPage > pageCount)
      onControlledPageChange?.(pageCount)
  }, [controlledPage, pageCount, onControlledPageChange])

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
            // Le hook partagé remet déjà la page à 1 ; la pagination propre à la table doit le faire elle-même.
            if (!pagination) setPage(1)
          }}
        />
      ) : null}
    </div>
  )
}
