import { Coins } from "lucide-react"

import {
  BUDGET_COLUMN_WIDTHS as WIDTHS,
  budgetDefaultVisibleColumns,
  hasBudgetColumn,
  type BudgetColumnKey,
} from "@/components/features/admin/finances/budget/budget-table-widths"
import { enumBadge, labelBadge } from "@/components/features/admin/display/badges"
import { CompanyLogoTile } from "@/components/features/admin/display/CompanyLogoTile"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import { LoanCounterpartyTile } from "@/components/features/admin/finances/dettes/LoanCounterpartyTile"
import type { Column } from "@/components/features/admin/table/DataTable"
import {
  AMOUNT_COLUMN,
  DATE_COLUMN,
  hideableColumn,
  sortedLast,
  truncatedCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { assertNever } from "@/lib/assert-never"
import { PURCHASE_CATEGORY_ICONS, PURCHASE_CATEGORY_LABELS } from "@/lib/comptabilite/purchases"
import { formatEuroCents, formatWholeEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import {
  BUDGET_FREQUENCY_LABELS,
  LOAN_ROW_CATEGORY_LABEL,
  loanRowSubtitle,
  PAYMENT_ROW_CATEGORY_LABEL,
  rowAmountCents,
  rowCharge,
  rowExpense,
  rowFacts,
  rowFirstChargeOn,
  rowMonthlyCents,
  rowYearlyCents,
  type BudgetRow,
  type BudgetView,
} from "@/lib/finances/budget-views"
import {
  EXPENSE_CATEGORY_ICONS,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_FIELD_LABELS as LABELS,
  EXPENSE_USAGE_ICONS,
  EXPENSE_USAGE_LABELS,
} from "@/lib/finances/expenses"
import { LoanIcon, PlacementIcon } from "@/lib/icons"

// Visuel de la première colonne : le logo de l'entreprise liée, sinon le glyphe de la catégorie.
function leadingVisual(row: BudgetRow) {
  switch (row.kind) {
    case "expense": {
      const { company, category } = row.expense
      return company ? (
        <CompanyLogoTile logoFilename={company.logoFilename} />
      ) : (
        <GlyphTile icon={EXPENSE_CATEGORY_ICONS[category] ?? Coins} />
      )
    }
    case "loan":
      return <LoanCounterpartyTile company={row.loan.company} />
    case "payment":
      return <CompanyLogoTile logoFilename={row.placement.company.logoFilename} />
    case "purchase":
      return <GlyphTile icon={PURCHASE_CATEGORY_ICONS[row.purchase.category] ?? Coins} />
    default:
      return assertNever(row)
  }
}

function categoryCell(row: BudgetRow) {
  switch (row.kind) {
    case "expense":
      return enumBadge(row.expense.category, EXPENSE_CATEGORY_LABELS, EXPENSE_CATEGORY_ICONS)
    case "loan":
      return <EnumBadge label={LOAN_ROW_CATEGORY_LABEL} icon={LoanIcon} />
    case "payment":
      return <EnumBadge label={PAYMENT_ROW_CATEGORY_LABEL} icon={PlacementIcon} />
    case "purchase":
      return enumBadge(row.purchase.category, PURCHASE_CATEGORY_LABELS, PURCHASE_CATEGORY_ICONS)
    default:
      return assertNever(row)
  }
}

// Sans coût récurrent, la cellule reste vide.
function yearlyCell(yearlyCents: number | null) {
  return yearlyCents === null ? null : (
    <span className="text-muted-foreground">{formatWholeEuros(yearlyCents)}</span>
  )
}

type CellSpec = Pick<Column<BudgetRow>, "cell" | "sortValue" | "align" | "className">

export function budgetColumns(view: BudgetView, today: Date): Column<BudgetRow>[] {
  const visibleByDefault = budgetDefaultVisibleColumns(view)

  const column = (
    key: Exclude<BudgetColumnKey, "expense" | "actions">,
    spec: CellSpec,
  ): Column<BudgetRow> => ({
    key,
    header: LABELS[key],
    width: WIDTHS[key],
    ...hideableColumn(visibleByDefault, key),
    ...spec,
  })

  const monthly = (row: BudgetRow) => rowMonthlyCents(row, today)
  const yearly = (row: BudgetRow) => rowYearlyCents(row, today)
  const nextCharge = (row: BudgetRow) => rowCharge(row, today)?.on ?? null

  const columns: Column<BudgetRow>[] = [
    {
      key: "expense",
      header: LABELS.expense,
      width: WIDTHS.expense,
      identity: true,
      sortValue: (row) => rowFacts(row).name,
      // Toujours affichée : elle porte la recherche, qu'une colonne masquée perdrait.
      searchValue: (row) => {
        const { name, party } = rowFacts(row)
        return [name, party ?? ""].join(" ")
      },
      cell: (row) => {
        const { name, party } = rowFacts(row)
        const subtitle = row.kind === "loan" ? loanRowSubtitle(row.loan, today) : party
        return <TitleCell title={name} subtitle={subtitle} leading={leadingVisual(row)} />
      },
    },
    column("usage", {
      cell: (row) => enumBadge(rowFacts(row).usage, EXPENSE_USAGE_LABELS, EXPENSE_USAGE_ICONS),
    }),
    column("category", { cell: categoryCell }),
    column("frequency", {
      cell: (row) => labelBadge(BUDGET_FREQUENCY_LABELS[rowFacts(row).frequency]),
    }),
    column("amount", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => rowAmountCents(row, today),
      cell: (row) => formatEuroCents(rowAmountCents(row, today)),
    }),
    column("monthly", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => monthly(row) ?? 0,
      cell: (row) => formatEuroCents(monthly(row)),
    }),
    column("yearly", {
      ...AMOUNT_COLUMN,
      sortValue: (row) => yearly(row) ?? 0,
      cell: (row) => yearlyCell(yearly(row)),
    }),
    column("nextCharge", {
      ...DATE_COLUMN,
      sortValue: (row) => sortedLast(nextCharge(row)?.getTime()),
      cell: (row) => formatDateOnly(nextCharge(row)),
    }),
    column("firstChargeOn", {
      ...DATE_COLUMN,
      cell: (row) => formatDateOnly(rowFirstChargeOn(row)),
    }),
    column("endsOn", {
      ...DATE_COLUMN,
      cell: (row) => formatDateOnly(rowExpense(row)?.endsOn ?? null),
    }),
    column("notes", {
      className: "text-muted-foreground",
      cell: (row) => truncatedCell(rowExpense(row)?.notes),
    }),
  ]
  return columns.filter(({ key }) => hasBudgetColumn(view, key))
}
