import { PageJobButtonSlot } from "@/components/features/admin/agents/JobButtonSlot"
import { SourcingActions } from "@/components/features/admin/sourcing/SourcingActions"
import { SourcingSelectionProvider } from "@/components/features/admin/sourcing/SourcingSelection"
import { SourcingTable } from "@/components/features/admin/sourcing/SourcingTable"
import { SOURCING_SKELETON_WIDTHS } from "@/components/features/admin/sourcing/sourcing-table-widths"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { sourcingRows } from "@/lib/agent-jobs/sourcing-view"
import { settleAddLeadRuns } from "@/server/crm/job-runs"
import { findCandidateRuns } from "@/server/queries/job-runs"
import { findSourcingViewCandidates } from "@/server/queries/sourcing-candidates"

const SUBTITLE =
  "Sortis du dernier sourcing, les plus pertinents d'abord. Garder lance un ajout de lead par candidat, suivi ici jusqu'à la fin de son run."

async function SourcingSection() {
  const now = new Date()
  // Un ajout n'est rattaché à son lead qu'une fois terminé : seule la lecture des derniers runs attend ce rattachement.
  const settled = settleAddLeadRuns(now)
  const [candidates, runs] = await Promise.all([
    findSourcingViewCandidates(now),
    settled.then(() => findCandidateRuns(now)),
  ])
  return <SourcingTable rows={sourcingRows(candidates, runs)} />
}

export function SourcingViewPage() {
  return (
    <SourcingSelectionProvider>
      <AdminListPage
        title="Sourcing"
        subtitle={SUBTITLE}
        actions={
          <SourcingActions
            sourceButton={<PageJobButtonSlot job="SOURCE_LEADS" label="Lancer un sourcing" />}
          />
        }
        skeletonWidths={SOURCING_SKELETON_WIDTHS}
      >
        <SourcingSection />
      </AdminListPage>
    </SourcingSelectionProvider>
  )
}
