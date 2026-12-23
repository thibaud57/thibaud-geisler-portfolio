"use client"

import { useCallback, useMemo, useState } from "react"
import { Landmark } from "lucide-react"

import { ClearDeclarationDialog } from "@/components/features/admin/comptabilite/declarations/ClearDeclarationDialog"
import { declarationFacets } from "@/components/features/admin/comptabilite/declarations/declaration-columns"
import { buildUrssafDetail } from "@/components/features/admin/comptabilite/declarations/declaration-detail"
import type { DeclarationColumnKey } from "@/components/features/admin/comptabilite/declarations/declaration-table-widths"
import { urssafColumns } from "@/components/features/admin/comptabilite/declarations/urssaf-columns"
import { UrssafDeclarationFormDialog } from "@/components/features/admin/comptabilite/declarations/UrssafDeclarationFormDialog"
import { useRowDetail } from "@/components/features/admin/detail/use-row-detail"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import type { Sections } from "@/components/features/admin/table/sections"
import { actionsColumn } from "@/components/features/admin/table/table-cells"
import { yearSections } from "@/lib/admin/year-sections"
import {
  urssafClearKind,
  urssafGroupMeta,
  urssafRows,
  urssafTotals,
  urssafYear,
  type UrssafRow,
} from "@/lib/comptabilite/declaration-views"
import { formatEuros } from "@/lib/currency"
import { dateColumnIsoDay, formatMonthYear, ofMonthYear } from "@/lib/date-time"
import type { CompanyId } from "@/lib/ids"
import { clearUrssafDeclarationAction } from "@/server/actions/declarations"
import type { AdminUrssafPeriod } from "@/server/queries/comptabilite"

const SECTIONS: Sections<UrssafRow, DeclarationColumnKey> = {
  ...yearSections(urssafYear),
  meta: urssafGroupMeta,
}

function footer(rows: readonly UrssafRow[]) {
  const { revenueEuros, contributionsEuros } = urssafTotals(rows)
  return {
    revenue: formatEuros(revenueEuros),
    contributions: formatEuros(contributionsEuros),
  }
}

interface Props {
  periods: readonly AdminUrssafPeriod[]
  today: Date
  publisherCompanyId: CompanyId | null
}

export function UrssafDeclarationsTable({ periods, today, publisherCompanyId }: Props) {
  // Survit à la désélection : « Modifier » ferme la vue détail avant d'ouvrir le formulaire.
  const [edited, setEdited] = useState<UrssafRow | null>(null)
  const rows = useMemo(() => urssafRows(periods, today), [periods, today])
  const build = useCallback(
    (row: UrssafRow) =>
      buildUrssafDetail(row, {
        publisherCompanyId,
        onEdit: () => {
          setEdited(row)
        },
      }),
    [publisherCompanyId],
  )
  const { open: openDetail, dialog } = useRowDetail({ rows, build })
  const columns = useMemo(
    () => [
      ...urssafColumns(publisherCompanyId),
      actionsColumn<UrssafRow>((row) => (
        <>
          <EditRowButton
            label={`Modifier la déclaration URSSAF ${ofMonthYear(row.month)}`}
            onClick={() => {
              setEdited(row)
            }}
          />
          {row.record ? (
            <ClearDeclarationDialog
              periodLabel={formatMonthYear(row.month)}
              kind={urssafClearKind(row, rows)}
              onDelete={() => clearUrssafDeclarationAction(dateColumnIsoDay(row.month))}
            />
          ) : null}
        </>
      )),
    ],
    [publisherCompanyId, rows],
  )
  const facets = useMemo(() => declarationFacets(rows, urssafYear), [rows])

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(row) => row.id}
        sections={SECTIONS}
        footer={footer}
        onRowClick={openDetail}
        rowLabel={(row) => `URSSAF, ${formatMonthYear(row.month)}`}
        facets={facets}
        searchPlaceholder="Rechercher une période"
        noun="période"
        empty={{
          icon: Landmark,
          title: "Aucune déclaration URSSAF",
          description:
            "La première période apparaîtra une fois écoulé le mois de votre première facture encaissée.",
        }}
      />
      {dialog}
      {edited ? (
        <UrssafDeclarationFormDialog
          key={edited.id}
          period={edited}
          open
          onOpenChange={(isOpen) => {
            if (!isOpen) setEdited(null)
          }}
        />
      ) : null}
    </>
  )
}
