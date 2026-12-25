import { ExternalLink } from "lucide-react"

import {
  DECLARATION_COLUMN_WIDTHS as WIDTHS,
  type DeclarationColumnKey,
} from "@/components/features/admin/comptabilite/declarations/declaration-table-widths"
import { LinkedInvoices } from "@/components/features/admin/comptabilite/LinkedInvoices"
import { enumBadge } from "@/components/features/admin/display/badges"
import type { Column } from "@/components/features/admin/table/DataTable"
import {
  DATE_COLUMN,
  enumFacet,
  hideableColumn,
  truncatedCell,
  yearFacet,
} from "@/components/features/admin/table/table-cells"
import type { Facet } from "@/lib/admin/facets"
import { buildGuardedAssetUrl } from "@/lib/assets"
import type { DeclarationRow } from "@/lib/comptabilite/declaration-views"
import {
  DECLARATION_FIELD_LABELS as LABELS,
  DECLARATION_ROW_STATUS_LABELS,
  DECLARATION_STATUS_ICONS,
} from "@/lib/comptabilite/declarations"
import { formatDateOnly } from "@/lib/date-time"
import { keysOf } from "@/lib/keys-of"
import { STANDALONE_LINK_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"

const ROW_STATUSES = keysOf(DECLARATION_ROW_STATUS_LABELS)

function fileCell({ record }: DeclarationRow) {
  const file = record?.file
  return file ? (
    <a
      href={buildGuardedAssetUrl(file.fileKey)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Ouvrir ${file.fileName}`}
      className={cn("inline-flex items-center gap-1.5", STANDALONE_LINK_CLASS)}
    >
      <ExternalLink aria-hidden className="size-4" />
      Ouvrir
    </a>
  ) : null
}

type ColumnKey = Exclude<DeclarationColumnKey, "period">
type CellSpec<T> = Pick<Column<T>, "cell" | "sortValue" | "align" | "className">
type ColumnOf<T> = (key: ColumnKey, spec: CellSpec<T>) => Column<T>

interface SharedColumns<T> {
  visibleByDefault: readonly DeclarationColumnKey[]
  yearOf: (row: T) => number
  period: Column<T>
  // Les colonnes propres à la vue (achats liés, montants), entre les factures liées et les dates.
  amounts: (column: ColumnOf<T>) => readonly Column<T>[]
}

export function declarationColumns<T extends DeclarationRow>({
  visibleByDefault,
  yearOf,
  period,
  amounts,
}: SharedColumns<T>): Column<T>[] {
  const column: ColumnOf<T> = (key, spec) => ({
    key,
    header: LABELS[key],
    width: WIDTHS[key],
    ...hideableColumn(visibleByDefault, key),
    ...spec,
  })

  // Une date absente se range avant toutes les autres.
  const dateColumn = (key: ColumnKey, pick: (row: T) => Date | null) =>
    column(key, {
      ...DATE_COLUMN,
      sortValue: (row) => pick(row)?.getTime() ?? -1,
      cell: (row) => formatDateOnly(pick(row)),
    })

  return [
    period,
    column("status", {
      cell: (row) =>
        enumBadge(row.rowStatus, DECLARATION_ROW_STATUS_LABELS, DECLARATION_STATUS_ICONS),
    }),
    column("year", { ...DATE_COLUMN, sortValue: yearOf, cell: (row) => String(yearOf(row)) }),
    column("invoices", { cell: (row) => <LinkedInvoices invoices={row.invoices} max={1} /> }),
    ...amounts(column),
    dateColumn("dueOn", (row) => row.dueOn),
    dateColumn("declaredOn", (row) => row.record?.declaredOn ?? null),
    dateColumn("debitedOn", (row) => row.record?.debitedOn ?? null),
    column("notes", {
      className: "text-muted-foreground",
      cell: (row) => truncatedCell(row.record?.notes),
    }),
    column("file", { cell: fileCell }),
  ]
}

export function declarationFacets<T extends DeclarationRow>(
  rows: readonly T[],
  yearOf: (row: T) => number,
  // Facettes propres à une vue, entre l'année et le statut.
  viewFacets: readonly Facet<T>[] = [],
): readonly Facet<T>[] {
  return [
    yearFacet(LABELS.year, rows.map(yearOf), yearOf),
    ...viewFacets,
    enumFacet(
      "status",
      LABELS.status,
      ROW_STATUSES,
      DECLARATION_ROW_STATUS_LABELS,
      (row) => row.rowStatus,
    ),
  ]
}
