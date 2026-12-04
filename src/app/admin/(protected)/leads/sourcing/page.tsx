import { SourcingViewPage } from "@/components/features/admin/sourcing/SourcingViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminSourcingPage() {
  await getCurrentUser()

  return <SourcingViewPage />
}
