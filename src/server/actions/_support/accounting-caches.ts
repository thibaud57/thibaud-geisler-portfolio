import { revalidatePath } from "next/cache"

import { ADMIN_BILLING_PATH, ADMIN_COMPANIES_PATH, ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"

// Le `layout` atteint les sous-routes : vues de la facturation, pages des missions qui montrent les factures d'un CRA ou d'une phase, fiche de la société qui liste ses taux.
export function invalidateAccountingCaches(): void {
  revalidatePath(ADMIN_BILLING_PATH, "layout")
  revalidatePath(ADMIN_MISSIONS_PATH, "layout")
  revalidatePath(ADMIN_COMPANIES_PATH, "layout")
}
