import { revalidatePath } from "next/cache"

import { ADMIN_BILLING_PATH, ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"

// Le `layout` des missions atteint leurs pages, qui montrent les factures d'un CRA ou d'une phase.
export function invalidateAccountingCaches(): void {
  revalidatePath(ADMIN_BILLING_PATH)
  revalidatePath(ADMIN_MISSIONS_PATH, "layout")
}
