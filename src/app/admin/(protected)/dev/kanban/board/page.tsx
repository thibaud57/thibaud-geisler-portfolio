import { Suspense } from "react"

import { BoardSkeleton } from "@/components/features/admin/board/BoardSkeleton"
import { DevCardsBoardView } from "@/components/features/admin/dev/cards/DevCardsBoardView"
import { NewDevCardButton } from "@/components/features/admin/dev/cards/NewDevCardButton"
import type { SingleSelectOption } from "@/components/features/admin/form/SingleSelectCombobox"
import { ADMIN_FULL_HEIGHT_CLASS, AdminPageShell } from "@/components/layout/admin/AdminPageShell"
import { Skeleton } from "@/components/ui/skeleton"
import { DEV_CARD_STATUSES } from "@/lib/dev/dev-cards"
import { getCurrentUser } from "@/lib/get-current-user"
import { findSyncedDevCards } from "@/server/dev/dev-runs"
import { findDevProjectOptions } from "@/server/queries/dev-projects"

async function BoardSection({ projectOptions }: { projectOptions: Promise<SingleSelectOption[]> }) {
  const [cards, options] = await Promise.all([findSyncedDevCards(), projectOptions])
  return <DevCardsBoardView cards={cards} projectOptions={options} />
}

export default async function AdminDevBoardPage() {
  await getCurrentUser()
  const projectOptions = findDevProjectOptions()

  return (
    <AdminPageShell
      className={ADMIN_FULL_HEIGHT_CLASS}
      title="Kanban"
      subtitle="Les cartes de tous les projets."
      actions={<NewDevCardButton projectOptions={projectOptions} />}
    >
      <Suspense
        fallback={
          <BoardSkeleton
            columns={DEV_CARD_STATUSES.length}
            toolbar={<Skeleton className="h-8 w-full max-w-80" />}
          />
        }
      >
        <BoardSection projectOptions={projectOptions} />
      </Suspense>
    </AdminPageShell>
  )
}
