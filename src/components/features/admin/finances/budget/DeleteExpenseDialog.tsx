"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { deleteExpenseAction } from "@/server/actions/expenses"
import type { AdminExpense } from "@/server/queries/finances"

export function DeleteExpenseDialog({ expense }: { expense: AdminExpense }) {
  return (
    <ConfirmDeleteDialog
      name={expense.name}
      description="La ligne sort du budget et des totaux. Pour un abonnement résilié, une date de fin garde l'historique."
      successMessage="Dépense supprimée"
      onDelete={() => deleteExpenseAction(expense.id)}
    />
  )
}
