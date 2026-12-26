import { LinkedInvoices } from "@/components/features/admin/comptabilite/LinkedInvoices"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { enumBadge } from "@/components/features/admin/display/badges"
import { companyBadges } from "@/components/features/admin/display/record-links"
import {
  euros,
  expectedAmount,
  partialAmount,
} from "@/components/features/admin/finances/previsionnel/forecast-amounts"
import {
  FORECAST_COLUMN_WIDTHS as WIDTHS,
  type ForecastColumnKey,
} from "@/components/features/admin/finances/previsionnel/forecast-table-widths"
import type { Column } from "@/components/features/admin/table/DataTable"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import { AMOUNT_COLUMN } from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { formatDays } from "@/lib/crm/opportunities"
import { formatWholeEuros } from "@/lib/currency"
import {
  collectedAndExpectedCents,
  FORECAST_FIELD_LABELS,
  type ForecastMonth,
} from "@/lib/finances/forecast"
import {
  FORECAST_STATE_ICONS,
  FORECAST_STATE_LABELS,
  isMixedMonth,
  monthName,
  projectedPart,
  shownNetCents,
} from "@/lib/finances/forecast-views"
import { cn } from "@/lib/utils"

// Le mois, en jour ISO : la clé de sa ligne.
export type ForecastRow = ForecastMonth & { readonly id: string }

type CellSpec = Pick<Column<ForecastRow>, "cell" | "sortValue" | "align" | "className">

// Une part projetée se lit en atténué ; mêlée à du réel, elle passe sous le total.
function producedCell(month: ForecastMonth) {
  const { producedCents, realCents, projectedCents } = month
  if (producedCents === 0) return null
  const amount = formatWholeEuros(producedCents)
  if (!isMixedMonth(month)) {
    return realCents === 0 ? <span className="text-muted-foreground">{amount}</span> : amount
  }
  return <StackedCell wrap="always" primary={amount} secondary={projectedPart(projectedCents)} />
}

function collectedCell({ collectedCents, expectedCents }: ForecastMonth) {
  const collected = euros(collectedCents)
  if (expectedCents === 0) return collected
  const expected = expectedAmount(expectedCents)
  return collected ? (
    <StackedCell wrap="always" primary={collected} secondary={expected} />
  ) : (
    expected
  )
}

function deductionsCell({ deductionsCents, partial }: ForecastMonth) {
  const amount =
    deductionsCents === 0 ? null : (
      <span className="text-muted-foreground">{formatWholeEuros(deductionsCents)}</span>
    )
  return partialAmount(amount, partial)
}

function netCell(month: ForecastMonth) {
  const net = shownNetCents(month)
  return partialAmount(net === null ? null : formatWholeEuros(net), month.partial)
}

export function forecastColumns(): Column<ForecastRow>[] {
  const column = (
    key: Exclude<ForecastColumnKey, "month" | "actions">,
    spec: CellSpec,
  ): Column<ForecastRow> => ({
    key,
    header: FORECAST_FIELD_LABELS[key],
    width: WIDTHS[key],
    hideable: true,
    ...spec,
  })

  return [
    {
      key: "month",
      header: FORECAST_FIELD_LABELS.month,
      width: WIDTHS.month,
      identity: true,
      sortValue: (row) => row.month.getTime(),
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: (row) =>
        [monthName(row.month), ...row.clients.map(({ name }) => name)].join(" "),
      cell: (row) => <TitleCell title={monthName(row.month)} />,
    },
    column("state", {
      cell: (row) => enumBadge(row.state, FORECAST_STATE_LABELS, FORECAST_STATE_ICONS),
    }),
    column("clients", {
      cell: (row) => <BadgeList labels={companyBadges(row.clients)} max={1} noun="clients" />,
    }),
    column("invoices", {
      cell: (row) => <LinkedInvoices invoices={row.invoices} max={1} />,
    }),
    column("days", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => row.days,
      cell: (row) => (row.days === 0 ? null : formatDays(row.days)),
    }),
    column("produced", {
      ...AMOUNT_COLUMN,
      // « dont X projetés » prend le padding de gauche, comme le bouton de tri : deux lignes et non trois.
      className: cn(AMOUNT_COLUMN.className, "pl-0"),
      sortValue: (row) => row.producedCents,
      cell: producedCell,
    }),
    column("collected", {
      ...AMOUNT_COLUMN,
      sortValue: collectedAndExpectedCents,
      cell: collectedCell,
    }),
    column("deductions", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => row.deductionsCents,
      cell: deductionsCell,
    }),
    column("net", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => row.netCents,
      cell: netCell,
    }),
  ]
}
