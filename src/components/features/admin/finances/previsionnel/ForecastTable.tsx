"use client"

import { useCallback, useMemo } from "react"
import { ChartLine } from "lucide-react"

import { useEditableRowDetail } from "@/components/features/admin/detail/use-editable-row-detail"
import { AdjustmentFormDialog } from "@/components/features/admin/finances/previsionnel/AdjustmentFormDialog"
import {
  forecastColumns,
  type ForecastRow,
} from "@/components/features/admin/finances/previsionnel/forecast-columns"
import {
  euros,
  partialAmount,
} from "@/components/features/admin/finances/previsionnel/forecast-amounts"
import { buildMonthDetail } from "@/components/features/admin/finances/previsionnel/month-detail"
import { DataTable } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { actionsColumn, enumFacet } from "@/components/features/admin/table/table-cells"
import { formatDays } from "@/lib/crm/opportunities"
import { dateColumnIsoDay, formatMonth } from "@/lib/date-time"
import { FORECAST_FIELD_LABELS, forecastFooter, type ForecastMonth } from "@/lib/finances/forecast"
import { FORECAST_STATE_LABELS, monthName } from "@/lib/finances/forecast-views"
import { keysOf } from "@/lib/keys-of"

const FACETS = [
  enumFacet(
    "state",
    FORECAST_FIELD_LABELS.state,
    keysOf(FORECAST_STATE_LABELS),
    FORECAST_STATE_LABELS,
    (row: ForecastRow) => row.state,
  ),
]

function footer(rows: readonly ForecastRow[]) {
  const totals = forecastFooter(rows)
  return {
    days: totals.days === 0 ? null : formatDays(totals.days),
    produced: euros(totals.producedCents),
    collected: euros(totals.collectedCents),
    deductions: partialAmount(euros(totals.deductionsCents), totals.partial),
    net: partialAmount(euros(totals.netCents), totals.partial),
  }
}

export function ForecastTable({ months }: { months: readonly ForecastMonth[] }) {
  const rows = useMemo(
    () => months.map((month) => ({ ...month, id: dateColumnIsoDay(month.month) })),
    [months],
  )
  const build = useCallback(
    (month: ForecastRow, { onEdit }: { onEdit: () => void }) => buildMonthDetail(month, onEdit),
    [],
  )
  // Un mois n'est pas une fiche de la base : hors de l'adresse et de l'assistant, qui refuserait son identifiant à l'envoi.
  const { open, dialog, form, openForm, closeForm, reopenAfterSave } = useEditableRowDetail({
    rows,
    build,
    inUrl: false,
    publish: false,
  })
  // La ligne relue, que la revalidation rafraîchit.
  const formRow = rows.find(({ id }) => id === form?.target?.id)

  const columns = useMemo(
    () => [
      ...forecastColumns(),
      actionsColumn<ForecastRow>((row) =>
        row.adjustable ? (
          <EditRowButton
            label={`Ajuster ${formatMonth(row.month)}`}
            onClick={() => {
              openForm(row)
            }}
          />
        ) : null,
      ),
    ],
    [openForm],
  )

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(row) => row.id}
        footer={footer}
        onRowClick={open}
        rowLabel={(row) => monthName(row.month)}
        facets={FACETS}
        searchPlaceholder="Rechercher un mois, un client"
        noun="période"
        empty={{ icon: ChartLine, title: "Aucun mois", description: "Aucun mois à afficher." }}
      />
      {dialog}
      {formRow ? (
        <AdjustmentFormDialog
          key={formRow.id}
          month={formRow}
          onClose={closeForm}
          onSaved={() => {
            reopenAfterSave(formRow)
          }}
        />
      ) : null}
    </>
  )
}
