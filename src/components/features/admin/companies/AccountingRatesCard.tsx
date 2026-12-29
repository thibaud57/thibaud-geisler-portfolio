"use client"

import { Percent } from "lucide-react"

import { AccountingRateFormDialog } from "@/components/features/admin/companies/AccountingRateFormDialog"
import { DeleteAccountingRateDialog } from "@/components/features/admin/companies/DeleteAccountingRateDialog"
import {
  rowActionsColumn,
  TableCard,
  type TableCardColumn,
} from "@/components/features/admin/detail/TableCard"
import { StackedCell } from "@/components/features/admin/table/StackedCell"
import {
  ACCOUNTING_RATE_FIELD_LABELS as LABELS,
  WITH_ACRE_LABELS,
} from "@/lib/comptabilite/accounting-rates"
import { formatBasisPoints, formatWholeEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import type { AdminAccountingRate } from "@/server/queries/comptabilite"

const COLUMNS: readonly TableCardColumn<AdminAccountingRate>[] = [
  {
    key: "validFrom",
    header: LABELS.validFrom,
    width: 120,
    cell: (rate) => (
      <div className="tabular-nums">
        <StackedCell
          primary={formatDateOnly(rate.validFrom)}
          secondary={
            rate.microCeilingCents === null
              ? null
              : `Plafond ${formatWholeEuros(rate.microCeilingCents)}`
          }
        />
      </div>
    ),
  },
  {
    key: "contributionRate",
    header: LABELS.contributionRate,
    width: 96,
    align: "end",
    cell: (rate) => (
      <div className="tabular-nums">
        <StackedCell
          primary={formatBasisPoints(rate.contributionRateBp)}
          secondary={rate.withAcre ? WITH_ACRE_LABELS.true : null}
        />
      </div>
    ),
  },
  {
    key: "taxProvisionRate",
    header: LABELS.taxProvisionRate,
    width: 72,
    align: "end",
    cell: (rate) => (
      <span className="tabular-nums">{formatBasisPoints(rate.taxProvisionRateBp)}</span>
    ),
  },
  rowActionsColumn((rate) => (
    <>
      <AccountingRateFormDialog rate={rate} />
      <DeleteAccountingRateDialog rate={rate} />
    </>
  )),
]

interface Props {
  rates: readonly AdminAccountingRate[]
}

export function AccountingRatesCard({ rates }: Props) {
  const latestFirst = rates.toReversed()

  return (
    <TableCard
      title="Taux de cotisations et de provision"
      description="Le taux en vigueur à l'encaissement s'applique à chaque facture."
      action={<AccountingRateFormDialog rate={null} />}
      noun="taux"
      columns={COLUMNS}
      rows={latestFirst}
      getRowId={(rate) => rate.id}
      empty={{
        icon: Percent,
        title: "Aucun taux",
        description: "Les cotisations et la provision ne se calculent pas sans taux.",
      }}
    />
  )
}
