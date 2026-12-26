import { enumBadge } from "@/components/features/admin/display/badges"
import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import {
  BANK_ACCOUNT_COLUMN_WIDTHS as WIDTHS,
  BANK_ACCOUNT_DEFAULT_COLUMNS,
  type BankAccountColumnKey,
} from "@/components/features/admin/finances/tresorerie/bank-account-table-widths"
import type { Column } from "@/components/features/admin/table/DataTable"
import {
  AMOUNT_COLUMN,
  DATE_COLUMN,
  hideableColumn,
  truncatedCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { formatBalanceCents } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import { BANK_ACCOUNT_FIELD_LABELS as LABELS } from "@/lib/finances/bank-accounts"
import {
  isBankAccount,
  TREASURY_KIND_ICONS,
  TREASURY_KIND_LABELS,
  type TreasuryRow,
} from "@/lib/finances/treasury-views"

type CellSpec = Pick<Column<TreasuryRow>, "cell" | "sortValue" | "align" | "className">

export function bankAccountColumns(): Column<TreasuryRow>[] {
  const column = (
    key: Exclude<BankAccountColumnKey, "account" | "actions">,
    header: string,
    spec: CellSpec,
  ): Column<TreasuryRow> => ({
    key,
    header,
    width: WIDTHS[key],
    ...hideableColumn(BANK_ACCOUNT_DEFAULT_COLUMNS, key),
    ...spec,
  })

  return [
    {
      key: "account",
      header: LABELS.account,
      width: WIDTHS.account,
      identity: true,
      sortValue: (row) => row.name,
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: ({ name, company }) => `${name} ${company.name}`,
      cell: ({ name, company }) => (
        <TitleCell
          title={name}
          subtitle={company.name}
          leading={<CompanyLogoTile logoFilename={company.logoFilename} />}
        />
      ),
    },
    column("kind", LABELS.kind, {
      cell: (row) => enumBadge(row.kind, TREASURY_KIND_LABELS, TREASURY_KIND_ICONS),
    }),
    column("balance", LABELS.balance, {
      ...AMOUNT_COLUMN,
      sortValue: (row) => row.balanceCents,
      cell: (row) => formatBalanceCents(row.balanceCents),
    }),
    column("balanceOn", LABELS.balanceOn, {
      ...DATE_COLUMN,
      sortValue: (row) => row.balanceOn.getTime(),
      cell: (row) => formatDateOnly(row.balanceOn),
    }),
    column("notes", LABELS.notes, {
      className: "text-muted-foreground",
      // Les notes d'un placement se lisent sur sa fiche.
      cell: (row) => (isBankAccount(row) ? truncatedCell(row.notes) : null),
    }),
  ]
}
