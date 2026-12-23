import { redirect } from "next/navigation"

import { ADMIN_DECLARATIONS_URSSAF_PATH } from "@/lib/admin/routes"
import { getCurrentUser } from "@/lib/get-current-user"

export default async function AdminDeclarationsPage() {
  await getCurrentUser()

  redirect(ADMIN_DECLARATIONS_URSSAF_PATH)
}
