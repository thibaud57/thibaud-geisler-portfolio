import { enumBadge } from "@/components/features/admin/display/badges"
import { PdfDownloadLink } from "@/components/features/admin/display/PdfDownloadLink"
import { GainCell } from "@/components/features/admin/finances/investissement/GainCell"
import { placementTitleCell } from "@/components/features/admin/finances/investissement/placement-columns"
import {
  STATEMENT_COLUMN_WIDTHS as WIDTHS,
  STATEMENT_DEFAULT_COLUMNS,
  type StatementColumnKey,
} from "@/components/features/admin/finances/investissement/placement-table-widths"
import type { Column } from "@/components/features/admin/table/DataTable"
import {
  AMOUNT_COLUMN,
  DATE_COLUMN,
  hideableColumn,
  sortedLast,
} from "@/components/features/admin/table/table-cells"
import { buildGuardedAssetUrl } from "@/lib/assets"
import { formatEuroCents, formatExactEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import { statementName, type StatementRow } from "@/lib/finances/placement-views"
import {
  PLACEMENT_CATEGORY_ICONS,
  PLACEMENT_CATEGORY_LABELS,
  PLACEMENT_FIELD_LABELS,
  STATEMENT_FIELD_LABELS as LABELS,
} from "@/lib/finances/placements"

type CellSpec = Pick<Column<StatementRow>, "cell" | "sortValue" | "align" | "className">

function reportCell(row: StatementRow) {
  const { file } = row.statement
  return file ? (
    <PdfDownloadLink
      href={buildGuardedAssetUrl(file.fileKey)}
      text={LABELS.report}
      label={`${LABELS.report} du relevé de ${statementName(row)}`}
      fileName={file.fileName}
    />
  ) : null
}

export function statementColumns(): Column<StatementRow>[] {
  const column = (
    key: Exclude<StatementColumnKey, "placement" | "actions">,
    header: string,
    spec: CellSpec,
  ): Column<StatementRow> => ({
    key,
    header,
    width: WIDTHS[key],
    ...hideableColumn(STATEMENT_DEFAULT_COLUMNS, key),
    ...spec,
  })

  return [
    {
      key: "placement",
      header: PLACEMENT_FIELD_LABELS.placement,
      width: WIDTHS.placement,
      identity: true,
      sortValue: ({ placement }) => placement.name,
      searchValue: ({ placement, year }) => `${placement.name} ${placement.company.name} ${year}`,
      cell: ({ placement }) => placementTitleCell(placement),
    },
    column("category", PLACEMENT_FIELD_LABELS.category, {
      cell: ({ placement }) =>
        enumBadge(placement.category, PLACEMENT_CATEGORY_LABELS, PLACEMENT_CATEGORY_ICONS),
    }),
    column("value", LABELS.value, {
      ...AMOUNT_COLUMN,
      sortValue: ({ statement }) => statement.valueCents,
      cell: ({ statement }) => formatEuroCents(statement.valueCents),
    }),
    column("paidIn", LABELS.paidInColumn, {
      ...AMOUNT_COLUMN,
      sortValue: ({ paidInCents }) => sortedLast(paidInCents),
      cell: ({ paidInCents }) => (paidInCents === null ? null : formatExactEuros(paidInCents)),
    }),
    column("gain", LABELS.gainColumn, {
      ...AMOUNT_COLUMN,
      sortValue: ({ gain }) => sortedLast(gain.kind === "known" ? gain.cents : null),
      cell: ({ gain }) => <GainCell gain={gain} />,
    }),
    column("statementOn", PLACEMENT_FIELD_LABELS.statementOn, {
      ...DATE_COLUMN,
      sortValue: ({ statement }) => statement.on.getTime(),
      cell: ({ statement }) => formatDateOnly(statement.on),
    }),
    column("report", LABELS.report, { cell: reportCell }),
  ]
}
