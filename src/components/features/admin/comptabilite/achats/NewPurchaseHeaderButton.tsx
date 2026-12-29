import { HeaderCreateButton } from "@/components/features/admin/form/CreateButton"
import { PurchaseFormDialog } from "@/components/features/admin/comptabilite/achats/PurchaseFormDialog"
import type { PurchasingData } from "@/server/queries/comptabilite"

interface Props {
  // Promesse plutôt que lecture ici : la page la partage avec la table.
  data: Promise<PurchasingData>
}

async function NewPurchaseButton({ data }: Props) {
  const { vatLiableSince, expenseOptions } = await data
  return (
    <PurchaseFormDialog
      purchase={null}
      vatLiableSince={vatLiableSince}
      expenseOptions={expenseOptions}
    />
  )
}

export function NewPurchaseHeaderButton({ data }: Props) {
  return (
    <HeaderCreateButton label="Nouvel achat">
      <NewPurchaseButton data={data} />
    </HeaderCreateButton>
  )
}
