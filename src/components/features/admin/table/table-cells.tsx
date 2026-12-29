import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import type { ReactNode } from "react"
import type { Column } from "@/components/features/admin/table/DataTable"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import type { Facet } from "@/lib/admin/facets"
import type { StackedLines } from "@/lib/admin/stacked-lines"
import { ACTIONS_COLUMN_WIDTH } from "@/lib/admin/table-widths"
import { formatShortInstantDate, formatShortTimeOrNull } from "@/lib/date-time"
import type { IconComponent } from "@/lib/icons"

export type CellSpec<T> = Pick<Column<T>, "cell" | "sortValue" | "align" | "className">

// Fonctions et non composants : DataTable ne pose EmptyValue que sur un null reçu, pas sur un élément qui rend null.
export function truncatedCell(value: string | null | undefined) {
  if (!value) return null
  return <TruncateTooltip className="block w-full">{value}</TruncateTooltip>
}

export function stackedLinesCell(lines: StackedLines | null) {
  return lines ? <StackedCell primary={lines.primary} secondary={lines.secondary} /> : null
}

export function dateTimeCell(date: Date) {
  return stackedLinesCell({
    primary: formatShortInstantDate(date),
    secondary: formatShortTimeOrNull(date),
  })
}

export function hideableColumn<K extends string>(
  defaults: readonly K[],
  key: K,
): { hideable: true; defaultVisible: boolean } {
  return { hideable: true, defaultVisible: defaults.includes(key) }
}

export function actionsColumn<T>(cell: (row: T) => ReactNode): Column<T> {
  return {
    key: "actions",
    header: "Actions",
    width: ACTIONS_COLUMN_WIDTH,
    align: "right",
    rowActions: true,
    cell: (row) => <span className="inline-flex">{cell(row)}</span>,
  }
}

// Une valeur absente ou inconnue se range après toutes les autres, jamais parmi les zéros.
export const sortedLast = (value: number | null | undefined): number =>
  value ?? Number.POSITIVE_INFINITY

// Colonnes de même nature dans toutes les tables comptables.
export const AMOUNT_COLUMN = { align: "right", className: "tabular-nums" } as const
export const DATE_COLUMN = { className: "tabular-nums" } as const

// Les notes d'une fiche se lisent en atténué dans toutes les listes.
export function notesColumn<T>(notesOf: (row: T) => string | null | undefined): CellSpec<T> {
  return { className: "text-muted-foreground", cell: (row) => truncatedCell(notesOf(row)) }
}

export function yearFacet<T>(
  label: string,
  years: readonly number[],
  yearOf: (row: T) => number,
): Facet<T, "year"> {
  const options = [...new Set(years)].toSorted((a, b) => b - a).map(String)
  return {
    key: "year",
    label,
    options: options.map((year) => ({ value: year, label: year })),
    values: (row) => [String(yearOf(row))],
  }
}

export function enumFacet<T, V extends string, FacetKey extends string>(
  key: FacetKey,
  label: string,
  values: readonly V[],
  labels: Record<V, string>,
  pick: (row: T) => V | readonly V[] | null,
): Facet<T, FacetKey> {
  return {
    key,
    label,
    options: values.map((value) => ({ value, label: labels[value] })),
    values: (row) => {
      const picked = pick(row)
      return picked === null ? [] : typeof picked === "string" ? [picked] : picked
    },
  }
}

// Glyphe par libellé plutôt que par valeur : BadgeList ne connaît que les libellés déjà résolus.
export function iconsByLabel<V extends string>(
  values: readonly V[],
  labels: Record<V, string>,
  icons: Record<V, IconComponent | null>,
): Record<string, IconComponent | null> {
  return Object.fromEntries(values.map((value) => [labels[value], icons[value]]))
}
