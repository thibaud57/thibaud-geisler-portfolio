import type { TableCardColumn } from "@/components/features/admin/detail/TableCard"
import { enumBadge } from "@/components/features/admin/display/badges"
import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { formatEuros } from "@/lib/currency"
import { formatDateOnly } from "@/lib/date-time"
import { dayProgressLabel } from "@/lib/missions/mission-view"
import {
  PHASE_FIELD_LABELS as LABELS,
  PHASE_STATUS_ICONS,
  PHASE_STATUS_LABELS,
} from "@/lib/missions/phases"
import type { PhaseRow } from "@/server/queries/missions"

const WIDTHS = {
  label: 176,
  // La plage de dates en mono a besoin de cette largeur.
  period: 216,
  dailyRate: 104,
  // L'anneau seul, le chiffre étant dans son infobulle.
  days: 64,
  amount: 112,
  status: 120,
} as const

// Nommées : chaque écran compose sa liste, la page Mission y ajoute la pièce contractuelle.
export function phaseColumns<T extends PhaseRow>() {
  return {
    label: {
      key: "label",
      header: LABELS.label,
      width: WIDTHS.label,
      cell: (phase) => (
        <span className="flex font-medium">
          <TruncateTooltip className="min-w-0">{phase.label}</TruncateTooltip>
        </span>
      ),
    },
    period: {
      key: "period",
      header: LABELS.period,
      width: WIDTHS.period,
      cell: (phase) => (
        <span className="text-muted-foreground tabular-nums">
          {formatDateOnly(phase.startDate)} → {formatDateOnly(phase.endDate)}
        </span>
      ),
    },
    dailyRate: {
      key: "dailyRate",
      header: LABELS.dailyRate,
      width: WIDTHS.dailyRate,
      align: "end",
      cell: (phase) => <span className="tabular-nums">{formatEuros(phase.dailyRate)}</span>,
    },
    days: {
      key: "days",
      header: LABELS.days,
      width: WIDTHS.days,
      align: "end",
      cell: (phase) => (
        <ProgressCircle
          value={phase.consumedDays}
          max={phase.soldDays}
          label={dayProgressLabel(phase.consumedDays, phase.soldDays)}
        />
      ),
    },
    amount: {
      key: "amount",
      header: LABELS.amount,
      width: WIDTHS.amount,
      align: "end",
      cell: (phase) => <span className="tabular-nums">{formatEuros(phase.amount)}</span>,
    },
    status: {
      key: "status",
      header: LABELS.status,
      width: WIDTHS.status,
      cell: (phase) => enumBadge(phase.status, PHASE_STATUS_LABELS, PHASE_STATUS_ICONS),
    },
  } satisfies Record<string, TableCardColumn<T>>
}
