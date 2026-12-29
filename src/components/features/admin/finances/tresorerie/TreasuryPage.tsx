import { bankAccountSkeletonWidths } from "@/components/features/admin/finances/tresorerie/bank-account-table-widths"
import { BankAccountsTable } from "@/components/features/admin/finances/tresorerie/BankAccountsTable"
import { NewBankAccountHeaderButton } from "@/components/features/admin/finances/tresorerie/NewBankAccountHeaderButton"
import { ReceivablesCard } from "@/components/features/admin/finances/tresorerie/ReceivablesCard"
import { SetAsideCard } from "@/components/features/admin/finances/tresorerie/SetAsideCard"
import { ThresholdsCard } from "@/components/features/admin/finances/tresorerie/ThresholdsCard"
import { TreasuryAlerts } from "@/components/features/admin/finances/tresorerie/TreasuryAlerts"
import {
  TreasuryIndicators,
  TreasuryIndicatorsSkeleton,
} from "@/components/features/admin/finances/tresorerie/TreasuryIndicators"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { Skeleton } from "@/components/ui/skeleton"
import { setAsideLines, thresholdViews } from "@/lib/finances/treasury-views"
import { findTreasuryForAdmin, type TreasuryData } from "@/server/queries/treasury"

// Les trois cartes et leur squelette : sur une rangée dès 1280 px, empilées au téléphone.
const CARDS_GRID = "grid grid-cols-[repeat(auto-fit,minmax(min(100%,--spacing(75)),1fr))] gap-4"

async function TreasurySection({ data }: { data: Promise<TreasuryData> }) {
  const treasury = await data
  const { today, rows, setAside, receivables, thresholds, companies } = treasury
  const views = thresholdViews(thresholds)

  return (
    <>
      <TreasuryIndicators {...treasury} />
      <TreasuryAlerts alerts={views.filter(({ ok }) => !ok)} />
      <BankAccountsTable rows={rows} companies={companies} />
      <div className={CARDS_GRID}>
        <SetAsideCard lines={setAsideLines(setAside, today.getUTCFullYear())} />
        <ReceivablesCard receivables={receivables} />
        <ThresholdsCard lines={views} />
      </div>
    </>
  )
}

export function TreasuryPage() {
  // Une seule lecture, partagée par le bouton et le contenu.
  const data = findTreasuryForAdmin(new Date())

  return (
    <AdminListPage
      title="Trésorerie"
      subtitle="Vos soldes, ce qui est dû et ce qui reste disponible."
      actions={<NewBankAccountHeaderButton data={data} />}
      fallback={
        <>
          <TreasuryIndicatorsSkeleton />
          <DataTableSkeleton columnWidths={bankAccountSkeletonWidths()} />
          <div className={CARDS_GRID}>
            <Skeleton className="h-74 rounded-xl" />
            <Skeleton className="h-74 rounded-xl" />
            <Skeleton className="h-74 rounded-xl" />
          </div>
        </>
      }
    >
      <TreasurySection data={data} />
    </AdminListPage>
  )
}
