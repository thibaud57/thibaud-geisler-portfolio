"use client"

import { useCallback, useMemo, useState } from "react"
import { ChartLine } from "lucide-react"

import { DetailDialog } from "@/components/features/admin/detail/DetailDialog"
import { afterDialogClose } from "@/components/features/admin/detail/use-row-detail"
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

interface OpenForm {
  readonly id: string
  // Ouvert depuis la vue détail, il la rouvre à l'enregistrement.
  readonly fromDetail: boolean
}

// Sans `useEditableRowDetail` : il publierait à l'assistant l'identifiant d'un mois, que l'envoi d'un message refuse.
export function ForecastTable({ months }: { months: readonly ForecastMonth[] }) {
  const rows = useMemo(
    () => months.map((month) => ({ ...month, id: dateColumnIsoDay(month.month) })),
    [months],
  )
  const [detailId, setDetailId] = useState<string | null>(null)
  const [form, setForm] = useState<OpenForm | null>(null)
  const detailRow = rows.find(({ id }) => id === detailId)
  const formRow = rows.find(({ id }) => id === form?.id)

  const closeDetailThen = useCallback((next: () => void) => {
    setDetailId(null)
    afterDialogClose(next)
  }, [])

  const columns = useMemo(
    () => [
      ...forecastColumns(),
      actionsColumn<ForecastRow>((row) =>
        row.adjustable ? (
          <EditRowButton
            label={`Ajuster ${formatMonth(row.month)}`}
            onClick={() => {
              setForm({ id: row.id, fromDetail: false })
            }}
          />
        ) : null,
      ),
    ],
    [],
  )

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(row) => row.id}
        footer={footer}
        onRowClick={(row) => {
          setDetailId(row.id)
        }}
        rowLabel={(row) => monthName(row.month)}
        facets={FACETS}
        searchPlaceholder="Rechercher un mois, un client"
        noun="période"
        empty={{ icon: ChartLine, title: "Aucun mois", description: "Aucun mois à afficher." }}
      />
      <DetailDialog
        detail={
          detailRow
            ? buildMonthDetail(detailRow, () => {
                setForm({ id: detailRow.id, fromDetail: true })
              })
            : null
        }
        onOpenChange={(open) => {
          if (!open) setDetailId(null)
        }}
        closeThen={closeDetailThen}
      />
      {form && formRow ? (
        <AdjustmentFormDialog
          key={form.id}
          month={formRow}
          onClose={() => {
            setForm(null)
          }}
          onSaved={() => {
            if (!form.fromDetail) return
            closeDetailThen(() => {
              setDetailId(form.id)
            })
          }}
        />
      ) : null}
    </>
  )
}
