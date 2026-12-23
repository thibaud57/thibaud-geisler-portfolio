import { Suspense } from "react"

import { InvoiceFormDialog } from "@/components/features/admin/comptabilite/facturation/InvoiceFormDialog"
import { NewInvoiceTrigger } from "@/components/features/admin/comptabilite/facturation/NewInvoiceTrigger"
import type { BillingData } from "@/server/queries/comptabilite"

interface Props {
  // Promesse plutôt que lecture ici : la page la partage avec la table.
  data: Promise<BillingData>
}

async function NewInvoiceButton({ data }: Props) {
  const { formContext } = await data
  return <InvoiceFormDialog invoice={null} context={formContext} />
}

export function NewInvoiceHeaderButton({ data }: Props) {
  return (
    // Lecture sans cache : sous <Suspense>.
    <Suspense fallback={<NewInvoiceTrigger disabled />}>
      <NewInvoiceButton data={data} />
    </Suspense>
  )
}
