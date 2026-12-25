import {
  BudgetIndicators,
  BudgetIndicatorsSkeleton,
} from "@/components/features/admin/finances/budget/BudgetIndicators"
import { budgetSkeletonWidths } from "@/components/features/admin/finances/budget/budget-table-widths"
import { BudgetTable } from "@/components/features/admin/finances/budget/BudgetTable"
import { NewExpenseHeaderButton } from "@/components/features/admin/finances/budget/NewExpenseHeaderButton"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { zonedToday } from "@/lib/date-time"
import {
  budgetIndicators,
  budgetRows,
  viewRows,
  viewUsage,
  type BudgetView,
} from "@/lib/finances/budget-views"
import { findBudgetForAdmin, type BudgetData } from "@/server/queries/finances"

const PAGES: Record<BudgetView, { title: string; subtitle: string }> = {
  all: {
    title: "Budget",
    subtitle: "Tout ce qui sort chaque mois : dépenses et achats ponctuels.",
  },
  perso: { title: "Budget perso", subtitle: "Les dépenses personnelles." },
  pro: {
    title: "Budget pro",
    subtitle: "Ce que l'activité coûte chaque mois et les achats ponctuels de l'année.",
  },
}

interface SectionProps {
  view: BudgetView
  today: Date
  budget: Promise<BudgetData>
}

async function BudgetSection({ view, today, budget }: SectionProps) {
  const data = await budget
  const rows = budgetRows(data, today)
  return (
    <>
      <BudgetIndicators indicators={budgetIndicators(view, rows, today)} />
      <BudgetTable
        rows={viewRows(view, rows)}
        companies={data.companies}
        view={view}
        today={today}
      />
    </>
  )
}

export function BudgetViewPage({ view }: { view: BudgetView }) {
  const { title, subtitle } = PAGES[view]
  const now = new Date()
  const today = zonedToday(now)
  // Une seule lecture, partagée par le bouton et la table.
  const budget = findBudgetForAdmin(now)

  return (
    <AdminListPage
      title={title}
      subtitle={subtitle}
      actions={<NewExpenseHeaderButton data={budget} defaultUsage={viewUsage(view) ?? "PERSO"} />}
      fallback={
        <>
          <BudgetIndicatorsSkeleton view={view} />
          <DataTableSkeleton columnWidths={budgetSkeletonWidths(view)} />
        </>
      }
    >
      <BudgetSection view={view} today={today} budget={budget} />
    </AdminListPage>
  )
}
