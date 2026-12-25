import type { Route } from "next"
import Link from "next/link"

import {
  BudgetIndicators,
  BudgetIndicatorsSkeleton,
} from "@/components/features/admin/finances/budget/BudgetIndicators"
import { budgetSkeletonWidths } from "@/components/features/admin/finances/budget/budget-table-widths"
import { BudgetTable } from "@/components/features/admin/finances/budget/BudgetTable"
import { NewExpenseHeaderButton } from "@/components/features/admin/finances/budget/NewExpenseHeaderButton"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { ADMIN_LOANS_PATH, ADMIN_PLACEMENTS_PATH } from "@/lib/admin/routes"
import { zonedToday } from "@/lib/date-time"
import {
  budgetIndicators,
  budgetRows,
  monthlyBreakdown,
  viewRows,
  viewUsage,
  type BudgetView,
} from "@/lib/finances/budget-views"
import { LoanIcon, PlacementIcon, type IconComponent } from "@/lib/icons"
import { findBudgetForAdmin, type BudgetData } from "@/server/queries/finances"

// L'écran où se modifient les lignes d'une vue qui ne s'alimente pas d'ici.
interface SourceScreen {
  label: string
  href: Route
  icon: IconComponent
}

const PAGES: Record<BudgetView, { title: string; subtitle: string; source?: SourceScreen }> = {
  all: {
    title: "Budget",
    subtitle: "Tout ce qui sort chaque mois : dépenses, prêts, versements et achats ponctuels.",
  },
  perso: {
    title: "Budget perso",
    subtitle: "Les dépenses personnelles, les prêts et les versements.",
  },
  pro: {
    title: "Budget pro",
    subtitle: "Ce que l'activité coûte chaque mois et les achats ponctuels de l'année.",
  },
  prets: {
    title: "Mensualités des prêts",
    subtitle: "La mensualité du moment de chaque prêt.",
    source: { label: "Ouvrir Dettes", href: ADMIN_LOANS_PATH, icon: LoanIcon },
  },
  versements: {
    title: "Versements programmés",
    subtitle: "Le versement mensuel de chaque placement.",
    source: { label: "Ouvrir Investissement", href: ADMIN_PLACEMENTS_PATH, icon: PlacementIcon },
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
  const shown = viewRows(view, rows)
  return (
    <>
      <BudgetIndicators
        indicators={budgetIndicators(view, rows, today)}
        monthlyHint={monthlyBreakdown(shown, today)}
      />
      <BudgetTable rows={shown} companies={data.companies} view={view} today={today} />
    </>
  )
}

function OpenScreenButton({ label, href, icon: Icon }: SourceScreen) {
  return (
    <Button asChild variant="outline">
      <Link href={href}>
        <Icon aria-hidden data-icon="inline-start" />
        <CompactLabel>{label}</CompactLabel>
      </Link>
    </Button>
  )
}

export function BudgetViewPage({ view }: { view: BudgetView }) {
  const { title, subtitle, source } = PAGES[view]
  const now = new Date()
  const today = zonedToday(now)
  // Une seule lecture, partagée par le bouton et la table.
  const budget = findBudgetForAdmin(now)

  return (
    <AdminListPage
      title={title}
      subtitle={subtitle}
      actions={
        source ? (
          <OpenScreenButton {...source} />
        ) : (
          <NewExpenseHeaderButton data={budget} defaultUsage={viewUsage(view) ?? "PERSO"} />
        )
      }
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
