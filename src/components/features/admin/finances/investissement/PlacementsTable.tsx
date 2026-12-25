"use client"

import { useCallback, useMemo } from "react"

import { DeletePlacementDialog } from "@/components/features/admin/finances/investissement/DeletePlacementDialog"
import { placementColumns } from "@/components/features/admin/finances/investissement/placement-columns"
import { usePlacementDetail } from "@/components/features/admin/finances/investissement/use-placement-detail"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import type { Sections } from "@/components/features/admin/table/sections"
import { actionsColumn, enumFacet } from "@/components/features/admin/table/table-cells"
import { formatExactEuros, formatSignedEuros, formatWholeEuros } from "@/lib/currency"
import {
  PLACEMENT_GROUP_LABELS,
  placementFooter,
  placementGroup,
  placementGroupMeta,
  placementRows,
} from "@/lib/finances/placement-views"
import {
  PLACEMENT_CATEGORIES,
  PLACEMENT_CATEGORY_LABELS,
  PLACEMENT_FIELD_LABELS as LABELS,
  PLACEMENT_STATUS_LABELS,
} from "@/lib/finances/placements"
import { PlacementIcon } from "@/lib/icons"
import { requireOption } from "@/lib/is-one-of"
import { keysOf } from "@/lib/keys-of"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminPlacement } from "@/server/queries/finances"

const GROUPS = keysOf(PLACEMENT_GROUP_LABELS)
const groupRank = (key: string) => GROUPS.indexOf(requireOption(GROUPS, key))

const SECTIONS: Sections<AdminPlacement> = {
  key: placementGroup,
  label: (key) => PLACEMENT_GROUP_LABELS[requireOption(GROUPS, key)],
  compare: (a, b) => groupRank(a) - groupRank(b),
  meta: placementGroupMeta,
}

const FACETS = [
  enumFacet(
    "category",
    LABELS.category,
    PLACEMENT_CATEGORIES,
    PLACEMENT_CATEGORY_LABELS,
    (placement: AdminPlacement) => placement.category,
  ),
  enumFacet(
    "status",
    LABELS.status,
    keysOf(PLACEMENT_STATUS_LABELS),
    PLACEMENT_STATUS_LABELS,
    (placement: AdminPlacement) => placement.status,
  ),
]

interface Props {
  // Par nom, l'ordre des listes de choix ; la table a le sien.
  placements: readonly AdminPlacement[]
  companies: readonly CompanyOption[]
  today: Date
}

export function PlacementsTable({ placements, companies, today }: Props) {
  const year = today.getUTCFullYear()
  const rows = useMemo(() => placementRows(placements), [placements])
  const { open, openForm, dialogs } = usePlacementDetail({ placements, companies, today })

  const columns = useMemo(
    () => [
      ...placementColumns(year),
      actionsColumn<AdminPlacement>((placement) => (
        <>
          <EditRowButton
            label={`Modifier ${placement.name}`}
            onClick={() => {
              openForm(placement)
            }}
          />
          <DeletePlacementDialog placement={placement} />
        </>
      )),
    ],
    [year, openForm],
  )
  const footer = useCallback(
    (filtered: readonly AdminPlacement[]) => {
      const totals = placementFooter(filtered, year)
      return {
        monthlyPayment: formatExactEuros(totals.monthlyPaymentCents),
        value: formatWholeEuros(totals.valueCents),
        paidIn: totals.paidInCents === null ? null : formatExactEuros(totals.paidInCents),
        gain: totals.gainCents === null ? null : formatSignedEuros(totals.gainCents),
      }
    },
    [year],
  )

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(placement) => placement.id}
        sections={SECTIONS}
        footer={footer}
        onRowClick={open}
        rowLabel={(placement) => placement.name}
        facets={FACETS}
        searchPlaceholder="Rechercher un placement"
        noun="placement"
        empty={{
          icon: PlacementIcon,
          title: "Aucun placement",
          description: "Aucun placement pour le moment. Enregistrez-en un via le bouton ci-dessus.",
        }}
      />
      {dialogs}
    </>
  )
}
