import "server-only"

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"

// Les lectures admin n'ont aucun tag : seule la relecture des pages ouvertes s'invalide. Le `layout` racine couvre les écrans de mission, l'accueil et le menu des clients actifs.
export function revalidateAdminPages(): void {
  revalidatePath(ADMIN_ROOT, "layout")
}
