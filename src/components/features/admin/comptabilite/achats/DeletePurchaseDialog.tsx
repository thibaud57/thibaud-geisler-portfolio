"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deletePurchaseAction } from "@/server/actions/purchases"
import type { AdminPurchase } from "@/server/queries/comptabilite"

export function DeletePurchaseDialog({ purchase }: { purchase: AdminPurchase }) {
  return (
    <ConfirmDeleteDialog
      name={purchase.label}
      description={
        purchase.attached
          ? "Sa facture est supprimée avec lui. La déclaration déjà faite garde ses montants et signale l'écart."
          : "Sa facture est supprimée avec lui et sa TVA sort de la déclaration."
      }
      successMessage="Achat supprimé"
      onDelete={() => deletePurchaseAction(purchase.id)}
    />
  )
}
