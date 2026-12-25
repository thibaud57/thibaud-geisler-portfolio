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

// Sans son paiement, un achat rattaché perdrait le jour qui l'a placé dans sa déclaration.
export const UNPAY_PURCHASE_REFUSAL =
  "This purchase is attached to a VAT declaration, so only the owner can clear its paidOn, in the admin. To correct the date, send the other day in paidOn."

export function purchaseDeleteRefusal({ attached }: { attached: boolean }): string | null {
  return attached
    ? "This purchase is attached to a VAT declaration, which counts it, so only the owner can delete it, in the admin. An agent cannot delete it: leave it as is."
    : null
}
