import { DEV_CARD_SKELETON_WIDTHS } from "@/components/features/admin/dev/cards/dev-card-table-widths"
import { DevCardsTable } from "@/components/features/admin/dev/cards/DevCardsTable"
import { NewDevCardButton } from "@/components/features/admin/dev/cards/NewDevCardButton"
import type { SingleSelectOption } from "@/components/features/admin/form/SingleSelectCombobox"
import { AdminListPage } from "@/components/layout/admin/AdminListPage"
import { getCurrentUser } from "@/lib/get-current-user"
import { findSyncedDevCards } from "@/server/dev/dev-runs"
import { findDevProjectOptions } from "@/server/queries/dev-projects"

async function DevCardsSection({
  projectOptions,
}: {
  projectOptions: Promise<SingleSelectOption[]>
}) {
  const [cards, options] = await Promise.all([findSyncedDevCards(), projectOptions])
  return <DevCardsTable cards={cards} projectOptions={options} />
}

export default async function AdminDevCardsPage() {
  await getCurrentUser()
  const projectOptions = findDevProjectOptions()

  return (
    <AdminListPage
      title="Journal des cartes"
      subtitle="Toutes les cartes, la dernière mise à jour en premier."
      actions={<NewDevCardButton projectOptions={projectOptions} />}
      skeletonWidths={DEV_CARD_SKELETON_WIDTHS}
    >
      <DevCardsSection projectOptions={projectOptions} />
    </AdminListPage>
  )
}
