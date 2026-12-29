import { LinkedPurchases } from "@/components/features/admin/comptabilite/LinkedPurchases"
import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { enumBadge } from "@/components/features/admin/display/badges"
import { CompanyLink } from "@/components/features/admin/display/record-links"
import { formatEuroCents } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import {
  EXPENSE_CATEGORY_ICONS,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_FIELD_LABELS as LABELS,
  EXPENSE_FREQUENCY_LABELS,
  EXPENSE_USAGE_ICONS,
  EXPENSE_USAGE_LABELS,
  monthlyCostCents,
  nextChargeOn,
  yearlyCostCents,
} from "@/lib/finances/expenses"
import type { AdminExpense } from "@/server/queries/finances"

export function buildExpenseDetail(
  expense: AdminExpense,
  today: Date,
  onEdit: () => void,
): DetailContent {
  const { company } = expense

  return {
    title: expense.name,
    badges: [headerBadge(expense.usage, EXPENSE_USAGE_LABELS, EXPENSE_USAGE_ICONS)],
    sections: [
      {
        rows: [
          {
            label: LABELS.category,
            value: enumBadge(expense.category, EXPENSE_CATEGORY_LABELS, EXPENSE_CATEGORY_ICONS),
          },
          { label: LABELS.company, value: company ? <CompanyLink company={company} /> : null },
          { label: LABELS.frequency, value: EXPENSE_FREQUENCY_LABELS[expense.frequency] },
          { label: LABELS.amount, value: formatEuroCents(expense.amountCents) },
          { label: LABELS.monthly, value: formatEuroCents(monthlyCostCents(expense, today)) },
          { label: LABELS.yearly, value: formatEuroCents(yearlyCostCents(expense, today)) },
          { label: LABELS.nextCharge, value: formatDateOnly(nextChargeOn(expense, today)) },
          { label: LABELS.firstChargeOn, value: formatDateOnly(expense.firstChargeOn) },
          { label: LABELS.endsOn, value: formatDateOnly(expense.endsOn) },
          // Seule une dépense professionnelle porte des achats.
          ...(expense.usage === "PRO"
            ? [
                {
                  label: LABELS.purchases,
                  value: <LinkedPurchases purchases={expense.purchases} max={Infinity} />,
                },
              ]
            : []),
        ],
      },
      textSection(LABELS.notes, expense.notes),
    ],
    onEdit,
  }
}
