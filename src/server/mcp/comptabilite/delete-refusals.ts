import "server-only"

import type { DeclarationStatus } from "@/lib/comptabilite/declarations"

// Refus propres aux agents : l'admin garde l'effacement d'une déclaration prélevée.

// Sans sa date de prélèvement, la fiche redeviendrait effaçable.
export const UNDEBIT_REFUSAL =
  "This declaration was debited (PRELEVEE), so only the owner can clear its debitedOn, in the admin: without it, the record could be deleted. To correct the date, send the other day in debitedOn."

export function declarationDeleteRefusal({ status }: { status: DeclarationStatus }): string | null {
  return status === "PRELEVEE"
    ? "This declaration was debited (PRELEVEE), so only the owner can clear its record, in the admin. An agent cannot delete it: leave it as is."
    : null
}
