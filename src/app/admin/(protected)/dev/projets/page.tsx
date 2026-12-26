import { DevProjectsViewPage } from "@/components/features/admin/dev/projects/DevProjectsViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminDevProjectsPage() {
  await getCurrentUser()

  return <DevProjectsViewPage />
}
