import { notFound, redirect } from "next/navigation"

import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"
import { findPublisherCompanyId } from "@/server/queries/legal"

// Les taux se lisent sur la fiche de la société de l'éditeur, que le fil de l'admin ne connaît pas.
export default async function AccountingRatesPage() {
  await getCurrentUser()
  const companyId = await findPublisherCompanyId()
  if (!companyId) notFound()

  redirect(`${ADMIN_COMPANIES_PATH}/${companyId}`)
}
