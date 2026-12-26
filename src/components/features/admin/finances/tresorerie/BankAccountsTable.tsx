"use client"

import { useCallback, useMemo } from "react"
import { useRouter } from "next/navigation"

import { useEditableRowDetail } from "@/components/features/admin/detail/use-editable-row-detail"
import { bankAccountColumns } from "@/components/features/admin/finances/tresorerie/bank-account-columns"
import { buildBankAccountDetail } from "@/components/features/admin/finances/tresorerie/bank-account-detail"
import { BankAccountFormDialog } from "@/components/features/admin/finances/tresorerie/BankAccountFormDialog"
import { DeleteBankAccountDialog } from "@/components/features/admin/finances/tresorerie/DeleteBankAccountDialog"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { labelledSections } from "@/components/features/admin/table/labelled-sections"
import { OpenRowLink } from "@/components/features/admin/table/OpenRowLink"
import { actionsColumn, enumFacet } from "@/components/features/admin/table/table-cells"
import { placementDetailHref } from "@/lib/admin/routes"
import { formatBalanceCents } from "@/lib/currency"
import { BANK_ACCOUNT_FIELD_LABELS as LABELS } from "@/lib/finances/bank-accounts"
import {
  isBankAccount,
  TREASURY_GROUP_LABELS,
  TREASURY_KIND_LABELS,
  treasuryGroup,
  treasuryGroupMeta,
  treasuryTotals,
  type SavingsRow,
  type TreasuryRow,
} from "@/lib/finances/treasury-views"
import { TreasuryIcon } from "@/lib/icons"
import { keysOf } from "@/lib/keys-of"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminBankAccount } from "@/server/queries/finances"

const SECTIONS = labelledSections(TREASURY_GROUP_LABELS, treasuryGroup, treasuryGroupMeta)

const FACETS = [
  enumFacet(
    "kind",
    LABELS.kind,
    keysOf(TREASURY_KIND_LABELS),
    TREASURY_KIND_LABELS,
    (row: TreasuryRow) => row.kind,
  ),
]

// Une ligne d'épargne se modifie dans Investissement.
const savingsLink = (row: SavingsRow) => ({
  label: `Ouvrir ${row.name} dans Investissement`,
  href: placementDetailHref(row.id),
})

interface Props {
  rows: readonly TreasuryRow[]
  companies: readonly CompanyOption[]
}

export function BankAccountsTable({ rows, companies }: Props) {
  const router = useRouter()
  const accounts = useMemo(() => rows.filter(isBankAccount), [rows])
  const build = useCallback(
    (account: AdminBankAccount, { onEdit }: { onEdit: () => void }) =>
      buildBankAccountDetail(account, onEdit),
    [],
  )
  const {
    open: openDetail,
    dialog,
    form,
    openForm,
    closeForm,
    reopenAfterSave,
  } = useEditableRowDetail({ rows: accounts, build })
  const columns = useMemo(
    () => [
      ...bankAccountColumns(),
      actionsColumn<TreasuryRow>((row) =>
        isBankAccount(row) ? (
          <>
            <EditRowButton
              label={`Modifier ${row.name}`}
              onClick={() => {
                openForm(row)
              }}
            />
            <DeleteBankAccountDialog account={row} />
          </>
        ) : (
          <OpenRowLink {...savingsLink(row)} />
        ),
      ),
    ],
    [openForm],
  )
  const footer = useCallback(
    (filtered: readonly TreasuryRow[]) => ({
      balance: formatBalanceCents(treasuryTotals(filtered).balanceCents),
    }),
    [],
  )

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(row) => row.id}
        sections={SECTIONS}
        footer={footer}
        onRowClick={(row) => {
          if (isBankAccount(row)) openDetail(row)
          else router.push(savingsLink(row).href)
        }}
        rowLabel={(row) => row.name}
        rowAriaLabel={(row) => (isBankAccount(row) ? undefined : savingsLink(row).label)}
        facets={FACETS}
        searchPlaceholder="Rechercher un compte, une banque"
        noun="compte"
        empty={{
          icon: TreasuryIcon,
          title: "Aucun compte",
          description: "Aucun compte pour le moment. Enregistrez-en un via le bouton ci-dessus.",
        }}
      />
      {dialog}
      {form?.target ? (
        <BankAccountFormDialog
          key={form.target.id}
          account={form.target}
          companies={companies}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) closeForm()
          }}
          onSaved={() => {
            reopenAfterSave(accounts.find(({ id }) => id === form.target?.id))
          }}
        />
      ) : null}
    </>
  )
}
