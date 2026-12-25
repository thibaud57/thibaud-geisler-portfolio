import { Suspense } from "react"

import { AllocationCard } from "@/components/features/admin/finances/investissement/AllocationCard"
import {
  placementSkeletonWidths,
  statementSkeletonWidths,
} from "@/components/features/admin/finances/investissement/placement-table-widths"
import {
  PlacementHeaderButtons,
  PlacementHeaderButtonsSkeleton,
} from "@/components/features/admin/finances/investissement/PlacementHeaderButtons"
import {
  PlacementIndicators,
  PlacementIndicatorsSkeleton,
} from "@/components/features/admin/finances/investissement/PlacementIndicators"
import { PlacementsTable } from "@/components/features/admin/finances/investissement/PlacementsTable"
import { StatementsTable } from "@/components/features/admin/finances/investissement/StatementsTable"
import { YearEndValueCard } from "@/components/features/admin/finances/investissement/YearEndValueCard"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { zonedToday } from "@/lib/date-time"
import { formatShare } from "@/lib/finances/placements"
import {
  allocation,
  placementIndicators,
  TARGET_SUM_RULE,
  targetShareSum,
  yearEndValues,
  type PlacementView,
} from "@/lib/finances/placement-views"
import { findPlacementsForAdmin, type PlacementsData } from "@/server/queries/finances"

const PAGES: Record<PlacementView, { title: string; subtitle: string }> = {
  placements: {
    title: "Investissement",
    subtitle: "Valeur, versements et gain de chaque placement.",
  },
  annees: {
    title: "Relevés par année",
    subtitle: "La valeur de chaque placement à chaque relevé, ce qui a été versé et le gain.",
  },
}

// Les deux cartes de la vue Placements et leur squelette.
const CARDS_GRID = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,--spacing(105)),1fr))] gap-4"

interface SectionProps {
  view: PlacementView
  today: Date
  data: Promise<PlacementsData>
}

async function HeaderSection({ view, today, data }: SectionProps) {
  return <PlacementHeaderButtons view={view} today={today} {...await data} />
}

async function PlacementsSection({ view, today, data }: SectionProps) {
  const { placements, companies } = await data
  const year = today.getUTCFullYear()
  const yearEnd = <YearEndValueCard values={yearEndValues(placements, today)} year={year} />
  if (view === "annees") {
    return (
      <>
        {yearEnd}
        <StatementsTable placements={placements} companies={companies} today={today} />
      </>
    )
  }

  const targetSum = targetShareSum(placements)

  return (
    <>
      {targetSum === null || targetSum === 100 ? null : (
        <Alert variant="warning">
          <AlertTitle>Répartition cible à {formatShare(targetSum)}</AlertTitle>
          <AlertDescription>{TARGET_SUM_RULE}</AlertDescription>
        </Alert>
      )}
      <PlacementIndicators indicators={placementIndicators(placements, today)} year={year} />
      <div className={CARDS_GRID}>
        <AllocationCard rows={allocation(placements)} targetSum={targetSum} />
        {yearEnd}
      </div>
      <PlacementsTable placements={placements} companies={companies} today={today} />
    </>
  )
}

export function PlacementsViewPage({ view }: { view: PlacementView }) {
  const { title, subtitle } = PAGES[view]
  // Un seul « aujourd'hui » pour tout l'écran, celui du serveur.
  const today = zonedToday(new Date())
  // Une seule lecture, partagée par les boutons et le contenu.
  const data = findPlacementsForAdmin()

  return (
    <AdminListPage
      title={title}
      subtitle={subtitle}
      actions={
        <Suspense fallback={<PlacementHeaderButtonsSkeleton view={view} />}>
          <HeaderSection view={view} today={today} data={data} />
        </Suspense>
      }
      fallback={
        <>
          {view === "placements" ? (
            <>
              <PlacementIndicatorsSkeleton year={today.getUTCFullYear()} />
              <div className={CARDS_GRID}>
                {/* La répartition donne la hauteur, la courbe s'étire avec elle. */}
                <Skeleton className="h-127 rounded-xl" />
                <Skeleton className="min-h-82 rounded-xl" />
              </div>
            </>
          ) : (
            <Skeleton className="h-82 w-full rounded-xl" />
          )}
          <DataTableSkeleton
            columnWidths={view === "annees" ? statementSkeletonWidths() : placementSkeletonWidths()}
          />
        </>
      }
    >
      <PlacementsSection view={view} today={today} data={data} />
    </AdminListPage>
  )
}
