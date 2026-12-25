"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteLoanAction } from "@/server/actions/loans"
import type { AdminLoan } from "@/server/queries/finances"

export function DeleteLoanDialog({ loan }: { loan: AdminLoan }) {
  return (
    <ConfirmDeleteDialog
      name={loan.name}
      description="Ses phases, ses restants dus et ses documents sont supprimés, sa mensualité sort du budget."
      successMessage="Prêt supprimé"
      onDelete={() => deleteLoanAction(loan.id)}
    />
  )
}
