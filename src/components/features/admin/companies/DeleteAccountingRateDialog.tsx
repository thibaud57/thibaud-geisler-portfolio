"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import { formatDateOnly } from "@/lib/date-time"
import { deleteAccountingRateAction } from "@/server/actions/accounting-rates"
import type { AdminAccountingRate } from "@/server/queries/comptabilite"

interface Props {
  rate: AdminAccountingRate
}

export function DeleteAccountingRateDialog({ rate }: Props) {
  return (
    <ConfirmDeleteDialog
      name={formatDateOnly(rate.validFrom)}
      description="Les factures qui relevaient de ce taux prennent le précédent ou restent sans taux."
      successMessage="Taux supprimé"
      onDelete={() => deleteAccountingRateAction(rate.id)}
    />
  )
}
