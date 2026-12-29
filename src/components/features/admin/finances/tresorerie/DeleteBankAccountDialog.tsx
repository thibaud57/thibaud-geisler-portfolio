"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteBankAccountAction } from "@/server/actions/bank-accounts"
import type { AdminBankAccount } from "@/server/queries/finances"

export function DeleteBankAccountDialog({ account }: { account: AdminBankAccount }) {
  return (
    <ConfirmDeleteDialog
      name={account.name}
      description="Son solde sort du total et du disponible."
      successMessage="Compte supprimé"
      onDelete={() => deleteBankAccountAction(account.id)}
    />
  )
}
