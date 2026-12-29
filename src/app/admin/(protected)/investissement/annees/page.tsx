import { PlacementsViewPage } from "@/components/features/admin/finances/investissement/PlacementsViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminPlacementStatementsPage() {
  await getCurrentUser()

  return <PlacementsViewPage view="annees" />
}
