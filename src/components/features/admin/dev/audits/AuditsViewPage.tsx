import {
  AUDIT_SKELETON_WIDTHS,
  FINDING_SKELETON_WIDTHS,
} from "@/components/features/admin/dev/audits/audit-table-widths"
import {
  AuditIndicators,
  AuditIndicatorsSkeleton,
} from "@/components/features/admin/dev/audits/AuditIndicators"
import { AuditsTable } from "@/components/features/admin/dev/audits/AuditsTable"
import { FindingsTable } from "@/components/features/admin/dev/audits/FindingsTable"
import { NewAuditButton } from "@/components/features/admin/dev/audits/NewAuditButton"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { findSyncedDevAuditLists } from "@/server/dev/dev-runs"
import { findAuditableProjectOptions } from "@/server/queries/dev-projects"

const VIEWS = {
  findings: {
    title: "Constats",
    subtitle: "Ce que les audits ont relevé, par projet.",
    skeletonWidths: FINDING_SKELETON_WIDTHS,
  },
  audits: {
    title: "Audits",
    subtitle: "Audits lancés à la demande, par projet.",
    skeletonWidths: AUDIT_SKELETON_WIDTHS,
  },
} as const

interface Props {
  view: keyof typeof VIEWS
}

async function AuditsSection({ view }: Props) {
  const { audits, findings, indicators } = await findSyncedDevAuditLists()
  return (
    <>
      <AuditIndicators indicators={indicators} />
      {view === "audits" ? <AuditsTable audits={audits} /> : <FindingsTable findings={findings} />}
    </>
  )
}

export function AuditsViewPage({ view }: Props) {
  const { title, subtitle, skeletonWidths } = VIEWS[view]

  return (
    <AdminListPage
      title={title}
      subtitle={subtitle}
      actions={<NewAuditButton projectOptions={findAuditableProjectOptions()} />}
      fallback={
        <>
          <AuditIndicatorsSkeleton />
          <DataTableSkeleton columnWidths={skeletonWidths} />
        </>
      }
    >
      <AuditsSection view={view} />
    </AdminListPage>
  )
}
