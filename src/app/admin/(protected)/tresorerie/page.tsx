import { TreasuryPage } from "@/components/features/admin/finances/tresorerie/TreasuryPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminTreasuryPage() {
  await getCurrentUser()

  return <TreasuryPage />
}
