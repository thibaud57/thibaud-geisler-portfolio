import { ENGAGEMENT_SKELETON_WIDTHS } from "@/components/features/admin/engagements/engagement-table-widths"
import { EngagementsTable } from "@/components/features/admin/engagements/EngagementsTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { HISTORY_PAGE } from "@/lib/crm/engagements"
import { findEngagementsForAdmin } from "@/server/queries/engagements"

async function EngagementsSection() {
  const engagements = await findEngagementsForAdmin(new Date())
  return <EngagementsTable engagements={engagements} />
}

export function EngagementsViewPage() {
  return (
    <AdminListPage
      title={HISTORY_PAGE.title}
      subtitle={HISTORY_PAGE.subtitle}
      skeletonWidths={ENGAGEMENT_SKELETON_WIDTHS}
    >
      <EngagementsSection />
    </AdminListPage>
  )
}
