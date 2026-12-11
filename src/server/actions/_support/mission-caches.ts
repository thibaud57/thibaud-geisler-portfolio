import { revalidatePath } from "next/cache"

import { ADMIN_MISSIONS_PATH, ADMIN_ROOT } from "@/lib/admin/routes"

// Phases, pièces, CRA, chantiers et leur suivi se lisent tous sur les écrans de mission.
// Aucune page ne vit sur `/admin/missions` seul : le `layout` atteint toutes les pages dessous.
export function invalidateMissionCaches(): void {
  revalidatePath(ADMIN_MISSIONS_PATH, "layout")
}

// Les clients actifs se lisent dans le layout admin (menu) : le layout couvre aussi les écrans de mission.
export function invalidateActiveClientCaches(): void {
  revalidatePath(ADMIN_ROOT, "layout")
}
