import { BudgetViewPage } from "@/components/features/admin/finances/budget/BudgetViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminProBudgetPage() {
  await getCurrentUser()

  return <BudgetViewPage view="pro" />
}
