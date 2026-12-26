import { Suspense } from "react"

import { DevCardsBoardSkeleton } from "@/components/features/admin/dev/cards/DevCardsBoardSkeleton"
import { DevCardsBoardView } from "@/components/features/admin/dev/cards/DevCardsBoardView"
import { NewDevCardButton } from "@/components/features/admin/dev/cards/NewDevCardButton"
import { ADMIN_FULL_HEIGHT_CLASS, AdminPageShell } from "@/components/layout/admin/AdminPageShell"
import { getCurrentUser } from "@/lib/get-current-user"
import { findSyncedDevCards } from "@/server/dev/dev-runs"
import { findDevProjectOptions, type DevProjectOption } from "@/server/queries/dev-projects"

async function BoardSection({ projectOptions }: { projectOptions: Promise<DevProjectOption[]> }) {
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
      <Suspense fallback={<DevCardsBoardSkeleton />}>
        <BoardSection projectOptions={projectOptions} />
      </Suspense>
    </AdminPageShell>
  )
}
