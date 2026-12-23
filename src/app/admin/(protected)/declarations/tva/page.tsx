import { VAT_SKELETON_WIDTHS } from "@/components/features/admin/comptabilite/declarations/declaration-table-widths"
import { VatDeclarationsTable } from "@/components/features/admin/comptabilite/declarations/VatDeclarationsTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { zonedToday } from "@/lib/date-time"
import { getCurrentUser } from "@/lib/get-current-user"
import { findVatDeclarationsForAdmin } from "@/server/queries/comptabilite"
import { findPublisherCompanyId } from "@/server/queries/legal"

async function VatDeclarationsSection({ now }: { now: Date }) {
  const [data, publisherCompanyId] = await Promise.all([
    findVatDeclarationsForAdmin(now),
    findPublisherCompanyId(),
  ])

  return (
    <VatDeclarationsTable
      data={data}
      today={zonedToday(now)}
      publisherCompanyId={publisherCompanyId}
    />
  )
}

export default async function AdminVatDeclarationsPage() {
  await getCurrentUser()

  return (
    <AdminListPage
      title="Déclarations de TVA"
      subtitle="Les périodes de votre régime de TVA, déduites des factures encaissées."
      skeletonWidths={VAT_SKELETON_WIDTHS}
    >
      <VatDeclarationsSection now={new Date()} />
    </AdminListPage>
  )
}
