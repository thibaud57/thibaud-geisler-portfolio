import "server-only"

import { revalidatePath } from "next/cache"

import { ADMIN_ROOT } from "@/lib/admin/routes"

// Les lectures admin du domaine n'ont aucun tag : seule la relecture des pages ouvertes s'invalide. Elle couvre les pages Mission et CRA, l'accueil et le menu des clients actifs.
export function revalidateMissionPages(): void {
  revalidatePath(ADMIN_ROOT, "layout")
}
