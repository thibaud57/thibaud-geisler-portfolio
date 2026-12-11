import { revalidatePath } from "next/cache"

import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"

// Phases, pièces, CRA, chantiers et leur suivi se lisent tous sur les écrans de mission.
export function invalidateMissionCaches(): void {
  revalidatePath(ADMIN_MISSIONS_PATH)
}
