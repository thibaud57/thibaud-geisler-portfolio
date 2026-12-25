import { NewPurchaseHeaderButton } from "@/components/features/admin/comptabilite/achats/NewPurchaseHeaderButton"
import { purchaseSkeletonWidths } from "@/components/features/admin/comptabilite/achats/purchase-table-widths"
import {
  PurchaseIndicators,
  PurchaseIndicatorsSkeleton,
} from "@/components/features/admin/comptabilite/achats/PurchaseIndicators"
import { PurchasesTable } from "@/components/features/admin/comptabilite/achats/PurchasesTable"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { purchaseIndicators } from "@/lib/comptabilite/purchase-views"
import { zonedToday } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { findPurchasingDataForAdmin, type PurchasingData } from "@/server/queries/comptabilite"

async function PurchasesSection({ now, data }: { now: Date; data: Promise<PurchasingData> }) {
  const { purchases, vatLiableSince } = await data
  return (
    <>
      <PurchaseIndicators
        indicators={purchaseIndicators(purchases, zonedToday(now).getUTCFullYear())}
      />
      <PurchasesTable purchases={purchases} vatLiableSince={vatLiableSince} />
    </>
  )
}

export default async function AdminPurchasesPage() {
  await getCurrentUser()

  const now = new Date()
  // Une seule lecture, partagée par le bouton et la table.
  const data = findPurchasingDataForAdmin(now)

  return (
    <AdminListPage
      title="Achats"
      subtitle="Les factures reçues pour l'activité et leur TVA à récupérer."
      actions={<NewPurchaseHeaderButton data={data} />}
      fallback={
        <>
          <PurchaseIndicatorsSkeleton />
          <DataTableSkeleton columnWidths={purchaseSkeletonWidths()} />
        </>
      }
    >
      <PurchasesSection now={now} data={data} />
    </AdminListPage>
  )
}
