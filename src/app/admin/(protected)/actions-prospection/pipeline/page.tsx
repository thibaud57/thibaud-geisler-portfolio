import { Suspense } from "react"

import { BoardSkeleton } from "@/components/features/admin/board/BoardSkeleton"
import { ActionsBoard } from "@/components/features/admin/prospecting-actions/ActionsBoard"
import { NewActionHeaderButton } from "@/components/features/admin/prospecting-actions/NewActionHeaderButton"
import { ADMIN_FULL_HEIGHT_CLASS, AdminPageShell } from "@/components/layout/admin/AdminPageShell"
import { Skeleton } from "@/components/ui/skeleton"
import { BOARD_STATUSES } from "@/lib/crm/action-board"
import { getCurrentUser } from "@/lib/get-current-user"
import { findPersonOptionsWithLeadRole, type PersonOption } from "@/server/queries/persons"
import { findAllProspectingActionsForAdmin } from "@/server/queries/prospecting-actions"

async function BoardSection({ personOptions }: { personOptions: Promise<PersonOption[]> }) {
  const [actions, options] = await Promise.all([findAllProspectingActionsForAdmin(), personOptions])
  return <ActionsBoard actions={actions} personOptions={options} />
}

export default async function AdminActionsPipelinePage() {
  await getCurrentUser()
  const personOptions = findPersonOptionsWithLeadRole()

  return (
    <AdminPageShell
      className={ADMIN_FULL_HEIGHT_CLASS}
      title="Pipeline de prospection"
      subtitle="Les actions par statut."
      actions={<NewActionHeaderButton personOptions={personOptions} />}
    >
      <Suspense
        fallback={
          <BoardSkeleton
            columns={BOARD_STATUSES.length}
            toolbar={<Skeleton className="h-8 w-45" />}
          />
        }
      >
        <BoardSection personOptions={personOptions} />
      </Suspense>
    </AdminPageShell>
  )
}
