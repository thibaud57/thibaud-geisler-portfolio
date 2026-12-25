import { enumBadge } from "@/components/features/admin/display/badges"
import { LoanCounterpartyTile } from "@/components/features/admin/finances/dettes/LoanCounterpartyTile"
import {
  LOAN_COLUMN_WIDTHS as WIDTHS,
  LOAN_DEFAULT_COLUMNS,
  type LoanColumnKey,
} from "@/components/features/admin/finances/dettes/loan-table-widths"
import type { Column } from "@/components/features/admin/table/DataTable"
import {
  AMOUNT_COLUMN,
  DATE_COLUMN,
  hideableColumn,
  truncatedCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { formatEuroCents, formatWholeEuros } from "@/lib/currency"
import { formatShortMonthYear } from "@/lib/date-time"
import { loanEnd } from "@/lib/finances/loan-projection"
import {
  formatLoanRate,
  formatRepaidShare,
  latestBalance,
  loanCounterparty,
  LOAN_FIELD_LABELS as LABELS,
  LOAN_KIND_ICONS,
  LOAN_KIND_LABELS,
  LOAN_STATUS_ICONS,
  LOAN_STATUS_LABELS,
  LOAN_UNKNOWN_END_LABEL,
  loanStatus,
  loanTableSubtitle,
  repaidShare,
  shownPaymentCents,
  shownRateBp,
} from "@/lib/finances/loans"
import type { AdminLoan } from "@/server/queries/finances"

type CellSpec = Pick<Column<AdminLoan>, "cell" | "sortValue" | "align" | "className">

export function loanColumns(today: Date): Column<AdminLoan>[] {
  const column = (
    key: Exclude<LoanColumnKey, "loan" | "actions">,
    header: string,
    spec: CellSpec,
  ): Column<AdminLoan> => ({
    key,
    header,
    width: WIDTHS[key],
    ...hideableColumn(LOAN_DEFAULT_COLUMNS, key),
    ...spec,
  })

  // Sans fin calculable, après toute date.
  const endTime = (loan: AdminLoan) => {
    const end = loanEnd(loan)
    return end.kind === "unknown" ? Number.POSITIVE_INFINITY : end.on.getTime()
  }

  return [
    {
      key: "loan",
      header: LABELS.loan,
      width: WIDTHS.loan,
      identity: true,
      sortValue: (loan) => loan.name,
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: (loan) => `${loan.name} ${loanCounterparty(loan)}`,
      cell: (loan) => (
        <TitleCell
          title={loan.name}
          subtitle={loanTableSubtitle(loan)}
          leading={<LoanCounterpartyTile company={loan.company} />}
        />
      ),
    },
    column("status", LABELS.status, {
      cell: (loan) => enumBadge(loanStatus(loan, today), LOAN_STATUS_LABELS, LOAN_STATUS_ICONS),
    }),
    column("kind", LABELS.kind, {
      cell: (loan) => enumBadge(loan.kind, LOAN_KIND_LABELS, LOAN_KIND_ICONS),
    }),
    column("capital", LABELS.capital, {
      ...AMOUNT_COLUMN,
      sortValue: (loan) => loan.capitalCents,
      cell: (loan) => formatWholeEuros(loan.capitalCents),
    }),
    column("balance", LABELS.balance, {
      ...AMOUNT_COLUMN,
      sortValue: (loan) => latestBalance(loan).balanceCents,
      cell: (loan) => formatEuroCents(latestBalance(loan).balanceCents),
    }),
    column("payment", LABELS.payment, {
      ...AMOUNT_COLUMN,
      sortValue: (loan) => shownPaymentCents(loan, today) ?? 0,
      cell: (loan) => formatEuroCents(shownPaymentCents(loan, today)),
    }),
    column("rate", LABELS.rateColumn, {
      ...AMOUNT_COLUMN,
      cell: (loan) => {
        const rateBp = shownRateBp(loan.phases, today)
        return rateBp ? formatLoanRate(rateBp) : null
      },
    }),
    column("repaid", LABELS.repaid, {
      ...AMOUNT_COLUMN,
      sortValue: repaidShare,
      cell: (loan) => formatRepaidShare(repaidShare(loan)),
    }),
    column("startedOn", LABELS.startedOn, {
      ...DATE_COLUMN,
      sortValue: (loan) => loan.startedOn.getTime(),
      cell: (loan) => formatShortMonthYear(loan.startedOn),
    }),
    column("end", LABELS.end, {
      // « Non calculable » passe sur deux lignes : la ligne en a déjà la hauteur.
      className: "whitespace-normal tabular-nums",
      sortValue: endTime,
      cell: (loan) => {
        const end = loanEnd(loan)
        return end.kind === "unknown" ? LOAN_UNKNOWN_END_LABEL : formatShortMonthYear(end.on)
      },
    }),
    column("notes", LABELS.notes, {
      className: "text-muted-foreground",
      cell: (loan) => truncatedCell(loan.notes),
    }),
  ]
}
