"use client"

import { CalendarCheck, Plus } from "lucide-react"

import { EmptyValue } from "@/components/features/admin/display/EmptyValue"
import {
  ItemDate,
  ItemLine,
  RowActions,
  useDeleteItem,
} from "@/components/features/admin/display/ItemRow"
import { PdfDownloadLink } from "@/components/features/admin/display/PdfDownloadLink"
import { TitledBlock } from "@/components/features/admin/display/TitledBlock"
import { Button } from "@/components/ui/button"
import { buildGuardedAssetUrl } from "@/lib/assets"
import { formatEuroCents, formatExactEuros, formatSignedEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import { statementRows, type StatementRow } from "@/lib/finances/placement-views"
import {
  formatGainRate,
  STATEMENT_FIELD_LABELS as LABELS,
  type Gain,
} from "@/lib/finances/placements"
import { countOf } from "@/lib/text"
import { deleteStatementAction } from "@/server/actions/placements"
import { STATEMENT_DENIALS } from "@/server/actions/placements.types"
import type { AdminPlacement } from "@/server/queries/finances"

type Statement = AdminPlacement["statements"][number]

interface Props {
  placement: AdminPlacement
  onAdd: () => void
  onEdit: (statement: Statement) => void
}

export function StatementsBlock({ placement, onAdd, onEdit }: Props) {
  const { statements } = placement

  return (
    <TitledBlock
      title="Relevés"
      meta={countOf(statements.length, "relevé")}
      action={
        <Button type="button" variant="outline" size="sm" onClick={onAdd}>
          <Plus aria-hidden data-icon="inline-start" />
          Nouveau relevé
        </Button>
      }
      count={1}
    >
      <div className="min-w-0 text-sm">
        {statements.length === 0 ? (
          <EmptyValue />
        ) : (
          <ul className="flex flex-col gap-1">
            {statementRows([placement]).map((row) => (
              <StatementItem
                key={row.id}
                row={row}
                // Un placement garde au moins un relevé.
                removable={statements.length > 1}
                onEdit={onEdit}
              />
            ))}
          </ul>
        )}
      </div>
    </TitledBlock>
  )
}

function gainText(gain: Gain): string | null {
  if (gain.kind !== "known") return null
  const amount = formatSignedEuros(gain.cents)
  return gain.rate === null ? `gain ${amount}` : `gain ${formatGainRate(gain.rate)}, ${amount}`
}

function paidInText({ paidInCents, previousValueCents }: StatementRow): string | null {
  if (previousValueCents === null) return null
  return paidInCents === null ? "versements inconnus" : `${formatExactEuros(paidInCents)} versés`
}

interface ItemProps extends Pick<Props, "onEdit"> {
  row: StatementRow
  removable: boolean
}

function StatementItem({ row, removable, onEdit }: ItemProps) {
  const { placement, statement } = row
  const { deleting, remove } = useDeleteItem(
    () => deleteStatementAction(placement.id, statement.id),
    "Relevé supprimé",
    STATEMENT_DENIALS,
  )
  const day = formatDateOnly(statement.on)
  const editing = {
    subject: `le relevé du ${day}`,
    onEdit: () => {
      onEdit(statement)
    },
  }
  const details = [paidInText(row), gainText(row.gain)].filter((part) => part !== null)

  return (
    <ItemLine
      leading={<CalendarCheck aria-hidden className="size-4 text-muted-foreground" />}
      extra={
        statement.file ? (
          <PdfDownloadLink
            href={buildGuardedAssetUrl(statement.file.fileKey)}
            fileName={statement.file.fileName}
            label={`${LABELS.report} du relevé du ${day}`}
            text={LABELS.report}
          />
        ) : null
      }
      end={<ItemDate date={statement.on} />}
      actions={
        removable ? (
          <RowActions
            {...editing}
            confirmMessage="Supprimer ce relevé et son rapport ?"
            deleting={deleting}
            onDelete={remove}
          />
        ) : (
          <RowActions {...editing} />
        )
      }
    >
      <span className="tabular-nums">
        {formatEuroCents(statement.valueCents)}
        {details.length > 0 ? (
          <span className="text-muted-foreground"> · {details.join(" · ")}</span>
        ) : null}
      </span>
    </ItemLine>
  )
}
