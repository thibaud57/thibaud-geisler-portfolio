"use client"

import { useMemo } from "react"
import { CalendarCheck } from "lucide-react"

import { DeleteStatementDialog } from "@/components/features/admin/finances/investissement/DeleteStatementDialog"
import { statementColumns } from "@/components/features/admin/finances/investissement/statement-columns"
import { usePlacementDetail } from "@/components/features/admin/finances/investissement/use-placement-detail"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import type { Sections } from "@/components/features/admin/table/sections"
import { actionsColumn, enumFacet, yearFacet } from "@/components/features/admin/table/table-cells"
import { formatExactEuros, formatSignedEuros } from "@/lib/currency"
import {
  statementFooter,
  statementName,
  statementRows,
  yearGroupMeta,
  type StatementRow,
} from "@/lib/finances/placement-views"
import {
  PLACEMENT_CATEGORIES,
  PLACEMENT_CATEGORY_LABELS,
  PLACEMENT_FIELD_LABELS as LABELS,
} from "@/lib/finances/placements"
import type { CompanyOption } from "@/server/queries/companies"
import type { AdminPlacement } from "@/server/queries/finances"

const SECTIONS: Sections<StatementRow> = {
  key: (row) => String(row.year),
  label: (year) => year,
  compare: (a, b) => Number(b) - Number(a),
  meta: yearGroupMeta,
}

const CATEGORY_FACET = enumFacet(
  "category",
  LABELS.category,
  PLACEMENT_CATEGORIES,
  PLACEMENT_CATEGORY_LABELS,
  (row: StatementRow) => row.placement.category,
)

function footer(filtered: readonly StatementRow[]) {
  const { paidInCents, gainCents } = statementFooter(filtered)
  return {
    paidIn: paidInCents === null ? null : formatExactEuros(paidInCents),
    gain: gainCents === null ? null : formatSignedEuros(gainCents),
  }
}

interface Props {
  placements: readonly AdminPlacement[]
  companies: readonly CompanyOption[]
  today: Date
}

export function StatementsTable({ placements, companies, today }: Props) {
  const rows = useMemo(() => statementRows(placements), [placements])
  const facets = useMemo(
    () => [
      yearFacet(
        "Année",
        rows.map(({ year }) => year),
        (row: StatementRow) => row.year,
      ),
      CATEGORY_FACET,
    ],
    [rows],
  )
  const { open, editStatement, dialogs } = usePlacementDetail({ placements, companies, today })

  const columns = useMemo(
    () => [
      ...statementColumns(),
      actionsColumn<StatementRow>(({ placement, statement }) => (
        <>
          <EditRowButton
            label={`Modifier le relevé de ${statementName({ placement, statement })}`}
            onClick={() => {
              editStatement(placement, statement)
            }}
          />
          {/* Un placement garde au moins un relevé. */}
          {placement.statements.length > 1 ? (
            <DeleteStatementDialog placement={placement} statement={statement} />
          ) : null}
        </>
      )),
    ],
    [editStatement],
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
          open(row.placement)
        }}
        rowLabel={statementName}
        facets={facets}
        searchPlaceholder="Rechercher un placement"
        noun="relevé"
        empty={{
          icon: CalendarCheck,
          title: "Aucun relevé",
          description: "Aucun relevé pour le moment. Enregistrez-en un via le bouton ci-dessus.",
        }}
      />
      {dialogs}
    </>
  )
}
