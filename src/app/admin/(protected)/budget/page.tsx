import { BudgetViewPage } from "@/components/features/admin/finances/budget/BudgetViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminBudgetPage() {
  await getCurrentUser()

  return <BudgetViewPage view="all" />
}
