import { revalidatePath } from "next/cache"

import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"

// Aucune page ne vit sur `/admin/missions` seul : le `layout` atteint toutes les pages dessous.
export function invalidateMissionCaches(): void {
  revalidatePath(ADMIN_MISSIONS_PATH, "layout")
}
