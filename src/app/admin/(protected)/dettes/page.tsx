import { LoansPage } from "@/components/features/admin/finances/dettes/LoansPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminLoansPage() {
  await getCurrentUser()

  return <LoansPage />
}
