import { URSSAF_SKELETON_WIDTHS } from "@/components/features/admin/comptabilite/declarations/declaration-table-widths"
import { UrssafDeclarationsTable } from "@/components/features/admin/comptabilite/declarations/UrssafDeclarationsTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { zonedToday } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { findUrssafDeclarationsForAdmin } from "@/server/queries/comptabilite"
import { findPublisherCompanyId } from "@/server/queries/legal"

async function UrssafDeclarationsSection({ now }: { now: Date }) {
  const [periods, publisherCompanyId] = await Promise.all([
    findUrssafDeclarationsForAdmin(now),
    findPublisherCompanyId(),
  ])

  return (
    <UrssafDeclarationsTable
      periods={periods}
      today={zonedToday(now)}
      publisherCompanyId={publisherCompanyId}
    />
  )
}

export default async function AdminUrssafDeclarationsPage() {
  await getCurrentUser()

  return (
    <AdminListPage
      title="Déclarations URSSAF"
      subtitle="Une période par mois, déduite des factures encaissées."
      skeletonWidths={URSSAF_SKELETON_WIDTHS}
    >
      <UrssafDeclarationsSection now={new Date()} />
    </AdminListPage>
  )
}
