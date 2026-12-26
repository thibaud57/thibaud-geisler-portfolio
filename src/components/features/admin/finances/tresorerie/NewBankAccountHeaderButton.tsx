import { BankAccountFormDialog } from "@/components/features/admin/finances/tresorerie/BankAccountFormDialog"
import { HeaderCreateButton } from "@/components/features/admin/form/CreateButton"
import type { TreasuryData } from "@/server/queries/treasury"

// Promesse plutôt que lecture ici : la page la partage avec le contenu.
interface Props {
  data: Promise<TreasuryData>
}

async function NewBankAccountButton({ data }: Props) {
  const { companies } = await data
  return <BankAccountFormDialog account={null} companies={companies} />
}

export function NewBankAccountHeaderButton(props: Props) {
  return (
    <HeaderCreateButton label="Nouveau compte">
      <NewBankAccountButton {...props} />
    </HeaderCreateButton>
  )
}
