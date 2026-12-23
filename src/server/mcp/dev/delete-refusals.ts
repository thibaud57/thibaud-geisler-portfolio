import "server-only"

import type { JournalState } from "@/lib/admin/journal"

// Refus propre aux agents : un journal rempli est celui du propriétaire, seul l'admin le supprime avec le projet.
export function devProjectRefusal(journal: JournalState): string | null {
  return journal === "written"
    ? "This project has a written journal: only the owner deletes it, from the admin."
    : null
}
