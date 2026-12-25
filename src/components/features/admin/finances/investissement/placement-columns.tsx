import { enumBadge } from "@/components/features/admin/display/badges"
import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { GainCell } from "@/components/features/admin/finances/investissement/GainCell"
import {
  PLACEMENT_COLUMN_WIDTHS as WIDTHS,
  PLACEMENT_DEFAULT_COLUMNS,
  type PlacementColumnKey,
} from "@/components/features/admin/finances/investissement/placement-table-widths"
import type { Column } from "@/components/features/admin/table/DataTable"
import {
  AMOUNT_COLUMN,
  DATE_COLUMN,
  hideableColumn,
  sortedLast,
  truncatedCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { formatExactEuros, formatWholeEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import { yearPaidInCents } from "@/lib/finances/placement-views"
import {
  formatShare,
  latestStatement,
  PLACEMENT_CATEGORY_ICONS,
  PLACEMENT_CATEGORY_LABELS,
  PLACEMENT_FIELD_LABELS as LABELS,
  PLACEMENT_STATUS_ICONS,
  PLACEMENT_STATUS_LABELS,
  yearFigures,
  yearGain,
} from "@/lib/finances/placements"
import type { AdminPlacement } from "@/server/queries/finances"

type CellSpec = Pick<Column<AdminPlacement>, "cell" | "sortValue" | "align" | "className">

export const placementTitleCell = ({ name, company }: AdminPlacement) => (
  <TitleCell
    title={name}
    subtitle={company.name}
    leading={<CompanyLogoTile logoFilename={company.logoFilename} />}
  />
)

export function placementColumns(year: number): Column<AdminPlacement>[] {
  const column = (
    key: Exclude<PlacementColumnKey, "placement" | "actions">,
    header: string,
    spec: CellSpec,
  ): Column<AdminPlacement> => ({
    key,
    header,
    width: WIDTHS[key],
    ...hideableColumn(PLACEMENT_DEFAULT_COLUMNS, key),
    ...spec,
  })

  return [
    {
      key: "placement",
      header: LABELS.placement,
      width: WIDTHS.placement,
      identity: true,
      sortValue: (placement) => placement.name,
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: ({ name, company, vehicle }) => `${name} ${company.name} ${vehicle}`,
      cell: placementTitleCell,
    },
    column("status", LABELS.status, {
      cell: ({ status }) => enumBadge(status, PLACEMENT_STATUS_LABELS, PLACEMENT_STATUS_ICONS),
    }),
    column("category", LABELS.category, {
      cell: ({ category }) =>
        enumBadge(category, PLACEMENT_CATEGORY_LABELS, PLACEMENT_CATEGORY_ICONS),
    }),
    column("vehicle", LABELS.vehicle, {
      cell: ({ vehicle }) => truncatedCell(vehicle),
    }),
    column("monthlyPayment", LABELS.monthlyPayment, {
      ...AMOUNT_COLUMN,
      sortValue: (placement) => placement.monthlyPaymentCents,
      cell: ({ monthlyPaymentCents }) =>
        monthlyPaymentCents ? formatExactEuros(monthlyPaymentCents) : null,
    }),
    column("value", LABELS.value, {
      ...AMOUNT_COLUMN,
      sortValue: (placement) => sortedLast(latestStatement(placement)?.valueCents),
      cell: (placement) => {
        const latest = latestStatement(placement)
        return latest ? formatWholeEuros(latest.valueCents) : null
      },
    }),
    column("paidIn", LABELS.paidInOfYear(year), {
      ...AMOUNT_COLUMN,
      sortValue: (placement) => sortedLast(yearPaidInCents(placement, year)),
      cell: (placement) => {
        const cents = yearPaidInCents(placement, year)
        return cents === null ? null : formatExactEuros(cents)
      },
    }),
    column("gain", LABELS.gainOfYear(year), {
      ...AMOUNT_COLUMN,
      sortValue: (placement) => {
        const figures = yearFigures(placement, year)
        return sortedLast(figures.kind === "known" ? figures.gainCents : null)
      },
      cell: (placement) => <GainCell gain={yearGain(yearFigures(placement, year))} />,
    }),
    column("targetShare", LABELS.targetShareColumn, {
      ...AMOUNT_COLUMN,
      sortValue: (placement) => sortedLast(placement.targetShare),
      cell: ({ targetShare }) => (targetShare === null ? null : formatShare(targetShare)),
    }),
    column("statementOn", LABELS.statementOn, {
      ...DATE_COLUMN,
      sortValue: (placement) => sortedLast(latestStatement(placement)?.on.getTime()),
      cell: (placement) => formatDateOnly(latestStatement(placement)?.on ?? null),
    }),
    column("notes", LABELS.notes, {
      className: "text-muted-foreground",
      cell: ({ notes }) => truncatedCell(notes),
    }),
  ]
}
