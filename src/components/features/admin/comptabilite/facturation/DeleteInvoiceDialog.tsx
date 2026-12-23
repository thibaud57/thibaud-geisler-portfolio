"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteInvoiceAction } from "@/server/actions/invoices"
import type { AdminInvoice } from "@/server/queries/comptabilite"

export function DeleteInvoiceDialog({ invoice }: { invoice: AdminInvoice }) {
  return (
    <ConfirmDeleteDialog
      name={invoice.number}
      description="La numérotation légale doit rester continue et sans trou. La facture reste dans Indy."
      successMessage="Facture supprimée"
      onDelete={() => deleteInvoiceAction(invoice.id)}
    />
  )
}
