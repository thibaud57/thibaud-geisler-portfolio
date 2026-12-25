import { NewSpecSessionDialog } from "@/components/features/admin/dev/specs/NewSpecSessionDialog"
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

async function SessionsSection() {
  const { sessions, indicators } = await findSyncedDevSpecSessions()
  return (
    <>
      <SpecSessionIndicators indicators={indicators} />
      <SpecSessionsTable sessions={sessions} />
    </>
  )
}

// Sous <Suspense> : le bouton attend ses projets sans retenir la page.
async function NewSessionButton({
  projectOptions,
}: {
  projectOptions: Promise<DevProjectOption[]>
}) {
  return <NewSpecSessionDialog projectOptions={await projectOptions} preset={null} />
}

export default async function AdminDevSpecsPage() {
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
      <SessionsSection />
    </AdminListPage>
  )
}
