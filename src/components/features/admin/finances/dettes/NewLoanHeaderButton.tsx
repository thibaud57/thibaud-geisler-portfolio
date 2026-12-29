import { LoanFormDialog } from "@/components/features/admin/finances/dettes/LoanFormDialog"
import { HeaderCreateButton } from "@/components/features/admin/form/CreateButton"
import type { LoansData } from "@/server/queries/finances"

interface Props {
  // Promesse plutôt que lecture ici : la page la partage avec la table.
  data: Promise<LoansData>
  today: Date
}

async function NewLoanButton({ data, today }: Props) {
  const { companies } = await data
  return <LoanFormDialog loan={null} companies={companies} today={today} />
}

export function NewLoanHeaderButton(props: Props) {
  return (
    <HeaderCreateButton label="Nouveau prêt">
      <NewLoanButton {...props} />
    </HeaderCreateButton>
  )
}
