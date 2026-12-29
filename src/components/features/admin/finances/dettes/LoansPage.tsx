import { LoanBalanceChart } from "@/components/features/admin/finances/dettes/LoanBalanceChart"
import {
  LoanIndicators,
  LoanIndicatorsSkeleton,
} from "@/components/features/admin/finances/dettes/LoanIndicators"
import { loanSkeletonWidths } from "@/components/features/admin/finances/dettes/loan-table-widths"
import { LoansTable } from "@/components/features/admin/finances/dettes/LoansTable"
import { NewLoanHeaderButton } from "@/components/features/admin/finances/dettes/NewLoanHeaderButton"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { Skeleton } from "@/components/ui/skeleton"
import { zonedToday } from "@/lib/date-time"
import { balanceChartPoints, loanIndicators, loanRows } from "@/lib/finances/loan-views"
import { findLoansForAdmin, type LoansData } from "@/server/queries/finances"

interface SectionProps {
  today: Date
  data: Promise<LoansData>
}

async function LoansSection({ today, data }: SectionProps) {
  const { loans, companies } = await data
  return (
    <>
      <LoanIndicators indicators={loanIndicators(loans, today)} year={today.getUTCFullYear()} />
      <LoanBalanceChart points={balanceChartPoints(loans, today)} />
      <LoansTable loans={loanRows(loans)} companies={companies} today={today} />
    </>
  )
}

export function LoansPage() {
  // Un seul « aujourd'hui » pour tout l'écran, celui du serveur.
  const today = zonedToday(new Date())
  // Une seule lecture, partagée par le bouton et la table.
  const data = findLoansForAdmin()

  return (
    <AdminListPage
      title="Dettes"
      subtitle="Restant dû, mensualité et date de fin de chaque prêt."
      actions={<NewLoanHeaderButton data={data} today={today} />}
      fallback={
        <>
          <LoanIndicatorsSkeleton year={today.getUTCFullYear()} />
          <Skeleton className="h-82 w-full rounded-xl" />
          <DataTableSkeleton columnWidths={loanSkeletonWidths()} />
        </>
      }
    >
      <LoansSection today={today} data={data} />
    </AdminListPage>
  )
}
