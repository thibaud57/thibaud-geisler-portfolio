import { projectFilterOf } from "@/components/features/admin/dev/project-grouping"
import { OpeningSpecSessionDialog } from "@/components/features/admin/dev/specs/OpeningSpecSessionDialog"
import { SPEC_SESSION_SKELETON_WIDTHS } from "@/components/features/admin/dev/specs/spec-session-table-widths"
import {
  SpecSessionIndicators,
  SpecSessionIndicatorsSkeleton,
} from "@/components/features/admin/dev/specs/SpecSessionIndicators"
import { SpecSessionsTable } from "@/components/features/admin/dev/specs/SpecSessionsTable"
import { HeaderCreateButton } from "@/components/features/admin/form/CreateButton"
import { DataTableSkeleton } from "@/components/features/admin/table/DataTableSkeleton"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { NEW_SPEC_SESSION_DIALOG, SPEC_SESSIONS_PAGE } from "@/lib/dev/spec-sessions"
import { getCurrentUser } from "@/lib/get-current-user"
import { findSyncedDevSpecSessions } from "@/server/dev/dev-runs"
import { findRepoProjectOptions, type DevProjectOption } from "@/server/queries/dev-projects"

type SearchParams = PageProps<"/admin/dev/specs">["searchParams"]

async function SessionsSection({ searchParams }: { searchParams: SearchParams }) {
  const [{ sessions, indicators }, params] = await Promise.all([
    findSyncedDevSpecSessions(),
    searchParams,
  ])
  const filter = projectFilterOf(sessions, params)
  return (
    <>
      <SpecSessionIndicators indicators={indicators} />
      <SpecSessionsTable
        key={filter.tableKey}
        sessions={sessions}
        defaultFacetSelections={filter.selections}
      />
    </>
  )
}

// Sous <Suspense> : le bouton attend ses projets sans retenir la page.
async function NewSessionButton({
  projectOptions,
}: {
  projectOptions: Promise<DevProjectOption[]>
}) {
  return <OpeningSpecSessionDialog projectOptions={await projectOptions} preset={null} />
}

export default async function AdminDevSpecsPage({ searchParams }: PageProps<"/admin/dev/specs">) {
  await getCurrentUser()

  return (
    <AdminListPage
      title={SPEC_SESSIONS_PAGE.title}
      subtitle={SPEC_SESSIONS_PAGE.subtitle}
      actions={
        <HeaderCreateButton label={NEW_SPEC_SESSION_DIALOG.title}>
          <NewSessionButton projectOptions={findRepoProjectOptions()} />
        </HeaderCreateButton>
      }
      fallback={
        <>
          <SpecSessionIndicatorsSkeleton />
          <DataTableSkeleton columnWidths={SPEC_SESSION_SKELETON_WIDTHS} />
        </>
      }
    >
      <SessionsSection searchParams={searchParams} />
    </AdminListPage>
  )
}
