import { EngagementsViewPage } from "@/components/features/admin/engagements/EngagementsViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminHistoryPage() {
  await getCurrentUser()

  return <EngagementsViewPage />
}
