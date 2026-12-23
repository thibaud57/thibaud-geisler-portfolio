import { InvoicesViewPage } from "@/components/features/admin/comptabilite/facturation/InvoicesViewPage"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminActiveClientInvoicesPage() {
  await getCurrentUser()

  return <InvoicesViewPage view="clients-actifs" />
}
