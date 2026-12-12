"use client"

import { ConfirmDeleteDialog } from "@/components/features/admin/form/ConfirmDeleteDialog"
import type { DeleteOutcome } from "@/lib/admin/delete-outcome"
import {
  companyDeletionDenial,
  companyInUseReason,
  OWNER_COMPANY_DENIAL,
} from "@/lib/crm/companies"
import { deleteCompany } from "@/server/actions/companies"
import type { CompanyDeleteState } from "@/server/actions/companies.types"
import type { AdminCompany } from "@/server/queries/companies"

interface Props {
  company: AdminCompany
}

export function DeleteCompanyDialog({ company }: Props) {
  return (
    <ConfirmDeleteDialog
      name={company.name}
      description="Ses signaux sont supprimés avec elle."
      denied={companyDeletionDenial(company)}
      successMessage="Entreprise supprimée"
      onDelete={async (): Promise<DeleteOutcome | CompanyDeleteState> => {
        const state = await deleteCompany(company.id)
        // Le refus nomme ses causes : la raison se compose depuis l'état, pas depuis une table fixe.
        return state.message === "company_in_use"
          ? { status: "denied", reason: companyInUseReason(state) }
          : state
      }}
      denials={{ company_is_owner: OWNER_COMPANY_DENIAL }}
    />
  )
}
