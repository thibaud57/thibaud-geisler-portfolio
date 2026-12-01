import { AddLeadDialog } from "@/components/features/admin/leads/AddLeadDialog"
import { LeadsTable } from "@/components/features/admin/leads/LeadsTable"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { leadSkeletonWidths } from "@/components/features/admin/leads/lead-table-widths"
import { LEAD_VIEW_PAGES, type LeadView } from "@/lib/crm/lead-views"
import { findAllLeadsForAdmin } from "@/server/queries/leads"
import { findLeadLastRuns } from "@/server/queries/job-runs"
import { settleAddLeadRuns } from "@/server/crm/job-runs"
import { findActionTimelinesForAdmin } from "@/server/queries/prospecting-actions"

interface Props {
  view: LeadView
  initialDetailId?: string
}

async function LeadsSection({ view, initialDetailId }: Props) {
  // Un ajout n'est rattaché à son lead qu'une fois terminé : seule la lecture des derniers runs attend ce rattachement.
  const now = new Date()
  const settled = settleAddLeadRuns(now)
  const [leads, actions, lastRuns] = await Promise.all([
    findAllLeadsForAdmin(),
    findActionTimelinesForAdmin(),
    settled.then(() => findLeadLastRuns(now)),
  ])
  return (
    <LeadsTable
      leads={leads}
      lastRuns={lastRuns}
      view={view}
      actions={actions}
      initialDetailId={initialDetailId}
    />
  )
}

export function LeadsViewPage({ view, initialDetailId }: Props) {
  const { title, subtitle } = LEAD_VIEW_PAGES[view]

  return (
    <AdminListPage
      title={title}
      subtitle={subtitle}
      actions={<AddLeadDialog />}
      skeletonWidths={leadSkeletonWidths(view)}
    >
      <LeadsSection view={view} initialDetailId={initialDetailId} />
    </AdminListPage>
  )
}
