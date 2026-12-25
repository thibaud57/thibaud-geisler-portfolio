import { Suspense } from "react"

import { NewPurchaseTrigger } from "@/components/features/admin/comptabilite/achats/NewPurchaseTrigger"
import { PurchaseFormDialog } from "@/components/features/admin/comptabilite/achats/PurchaseFormDialog"
import type { PurchasingData } from "@/server/queries/comptabilite"

interface Props {
  // Promesse plutôt que lecture ici : la page la partage avec la table.
  data: Promise<PurchasingData>
}

async function NewPurchaseButton({ data }: Props) {
  const { vatLiableSince } = await data
  return <PurchaseFormDialog purchase={null} vatLiableSince={vatLiableSince} />
}

export function NewPurchaseHeaderButton({ data }: Props) {
  return (
    // Lecture sans cache : sous <Suspense>.
    <Suspense fallback={<NewPurchaseTrigger disabled />}>
      <NewPurchaseButton data={data} />
    </Suspense>
  )
}
