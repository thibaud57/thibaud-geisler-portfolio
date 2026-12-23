import { InvoicesViewPage } from "@/components/features/admin/comptabilite/facturation/InvoicesViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminYearlyInvoicesPage() {
  await getCurrentUser()

  return <InvoicesViewPage view="annee" />
}
