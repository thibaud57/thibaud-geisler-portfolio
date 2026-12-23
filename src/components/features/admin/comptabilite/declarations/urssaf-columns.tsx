import { ContributionsAmount } from "@/components/features/admin/comptabilite/ContributionsAmount"
import { declarationColumns } from "@/components/features/admin/comptabilite/declarations/declaration-columns"
import {
  DECLARATION_COLUMN_WIDTHS as WIDTHS,
  URSSAF_DEFAULT_COLUMNS,
} from "@/components/features/admin/comptabilite/declarations/declaration-table-widths"
import { DriftAmount } from "@/components/features/admin/comptabilite/declarations/DriftAmount"
import type { Column } from "@/components/features/admin/table/DataTable"
import { AMOUNT_COLUMN } from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { assertNever } from "@/lib/assert-never"
import {
  contributionsDisplayOf,
  contributionsEurosOf,
  urssafYear,
  type UrssafRow,
} from "@/lib/comptabilite/declaration-views"
import { DECLARATION_FIELD_LABELS as LABELS } from "@/lib/comptabilite/declarations"
import { formatBasisPoints, formatEuros } from "@/lib/currency"
import { formatMonthYear } from "@/lib/date-time"
import type { CompanyId } from "@/lib/ids"
import { capitalize } from "@/lib/text"
import type { AdminUrssafPeriod } from "@/server/queries/comptabilite"

export function urssafRevenue({ revenueEuros, drift }: AdminUrssafPeriod) {
  const amount = formatEuros(revenueEuros)
  return (
    <DriftAmount
      drift={drift && { declared: amount, current: formatEuros(drift.currentRevenueEuros) }}
    >
      {amount}
    </DriftAmount>
  )
}

export function urssafContributions(
  period: AdminUrssafPeriod,
  publisherCompanyId: CompanyId | null,
) {
  const amount = formatEuros(contributionsEurosOf(period))
  const display = contributionsDisplayOf(period)
  switch (display) {
    case "amount_only":
      return amount
    case "absent":
      return null
    case "with_rate":
    case "missing_rate":
      return (
        <ContributionsAmount
          amount={amount}
          rate={period.appliedRate}
          publisherCompanyId={publisherCompanyId}
        />
      )
    default:
      return assertNever(display)
  }
}

export function urssafColumns(publisherCompanyId: CompanyId | null): Column<UrssafRow>[] {
  return declarationColumns<UrssafRow>({
    visibleByDefault: URSSAF_DEFAULT_COLUMNS,
    yearOf: urssafYear,
    period: {
      key: "period",
      header: LABELS.period,
      width: WIDTHS.period,
      identity: true,
      sortValue: (row) => row.month.getTime(),
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: (row) =>
        [formatMonthYear(row.month), ...row.invoices.map(({ number }) => number)].join(" "),
      cell: (row) => <TitleCell title={capitalize(formatMonthYear(row.month))} />,
    },
    amounts: (column) => [
      column("revenue", {
        ...AMOUNT_COLUMN,
        sortValue: (row) => row.revenueEuros,
        cell: urssafRevenue,
      }),
      column("contributionRate", {
        ...AMOUNT_COLUMN,
        sortValue: (row) => row.appliedRate?.contributionRateBp ?? -1,
        cell: ({ appliedRate }) =>
          appliedRate ? formatBasisPoints(appliedRate.contributionRateBp) : null,
      }),
      column("contributions", {
        ...AMOUNT_COLUMN,
        sortValue: (row) => contributionsEurosOf(row) ?? -1,
        cell: (row) => urssafContributions(row, publisherCompanyId),
      }),
    ],
  })
}
