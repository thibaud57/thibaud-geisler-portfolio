import { ExpenseFormDialog } from "@/components/features/admin/finances/budget/ExpenseFormDialog"
import { HeaderCreateButton } from "@/components/features/admin/form/CreateButton"
import type { ExpenseUsage } from "@/generated/prisma/client"
import type { BudgetData } from "@/server/queries/finances"

interface Props {
  // Promesse plutôt que lecture ici : la page la partage avec la table.
  data: Promise<BudgetData>
  defaultUsage: ExpenseUsage
}

async function NewExpenseButton({ data, defaultUsage }: Props) {
  const { companies } = await data
  return <ExpenseFormDialog expense={null} defaultUsage={defaultUsage} companies={companies} />
}

export function NewExpenseHeaderButton(props: Props) {
  return (
    <HeaderCreateButton label="Nouvelle dépense">
      <NewExpenseButton {...props} />
    </HeaderCreateButton>
  )
}
