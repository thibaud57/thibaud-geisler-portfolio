"use client"

import { startTransition, useMemo, useState } from "react"
import { toast } from "sonner"

import { StatusBoard } from "@/components/features/admin/board/StatusBoard"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { OpenPointsBadge } from "@/components/features/admin/missions/workstreams/workstream-columns"
import type { WorkstreamStatus } from "@/generated/prisma/client"
import { GENERIC_ERROR_TOAST, WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import { formatDays } from "@/lib/crm/opportunities"
import { formatDateOnly } from "@/lib/date-time"
import { boardColumns, openTasksMessage, taskProgressRatio } from "@/lib/missions/workstream-view"
import {
  TONE_TEXT_CLASS,
  WORKSTREAM_PRIORITY_ICONS,
  WORKSTREAM_PRIORITY_LABELS,
  WORKSTREAM_STATUS_ICONS,
  WORKSTREAM_STATUS_LABELS,
  WORKSTREAM_STATUS_TONES,
  WORKSTREAM_TYPE_ICONS,
  WORKSTREAM_TYPE_LABELS,
} from "@/lib/missions/workstreams"
import { setWorkstreamStatusAction } from "@/server/actions/workstreams"
import type { WorkstreamStatusState } from "@/server/actions/workstreams.types"
import type { WorkstreamRow } from "@/server/queries/workstreams"

const MOVE_ERROR_TOASTS = {
  workstream_not_found: WORKSTREAM_GONE_TOAST,
  unknown_error: GENERIC_ERROR_TOAST,
} as const satisfies Record<Extract<WorkstreamStatusState, { ok: false }>["message"], string>

function renderWorkstreamCard(row: WorkstreamRow) {
  return (
    <>
      <TruncateTooltip lines={2} className="text-sm font-medium">
        {row.title}
      </TruncateTooltip>
      <span className="flex flex-wrap items-center gap-1.5">
        {row.types.map((type) => (
          <EnumBadge
            key={type}
            label={WORKSTREAM_TYPE_LABELS[type]}
            icon={WORKSTREAM_TYPE_ICONS[type]}
          />
        ))}
        {row.openPointsCount > 0 ? <OpenPointsBadge count={row.openPointsCount} /> : null}
        <EnumBadge
          variant="outline"
          className="ml-auto"
          label={WORKSTREAM_PRIORITY_LABELS[row.priority]}
          icon={WORKSTREAM_PRIORITY_ICONS[row.priority]}
        />
      </span>
      <span className="flex items-center justify-between gap-2 font-mono text-xs text-muted-foreground tabular-nums">
        <span>{formatDateOnly(row.takenOn)}</span>
        <span>
          {taskProgressRatio(row.taskProgress)}
          {row.estimatedDays === null ? "" : ` · ${formatDays(row.estimatedDays)}`}
        </span>
      </span>
    </>
  )
}

// Le nom accessible de la carte reprend ce qu'elle montre : titre, priorité, types, date.
function workstreamCardLabel(row: WorkstreamRow): string {
  return [
    row.title,
    WORKSTREAM_PRIORITY_LABELS[row.priority],
    row.types.map((type) => WORKSTREAM_TYPE_LABELS[type]).join(" · "),
    formatDateOnly(row.takenOn),
  ].join(", ")
}

interface Props<T extends WorkstreamRow> {
  rows: readonly T[]
  onOpen: (row: T) => void
}

export function WorkstreamsBoard<T extends WorkstreamRow>({ rows, onOpen }: Props<T>) {
  // Incrémenté à l'échec d'un déplacement : le board remonte et remet l'aperçu dans les colonnes de la base.
  const [resyncKey, setResyncKey] = useState(0)

  const columns = useMemo(
    () =>
      boardColumns(rows).map(({ status, rows: items }) => ({
        status,
        label: WORKSTREAM_STATUS_LABELS[status],
        icon: WORKSTREAM_STATUS_ICONS[status],
        iconClassName: TONE_TEXT_CLASS[WORKSTREAM_STATUS_TONES[status]],
        items,
      })),
    [rows],
  )

  function handleMove(row: T, status: WorkstreamStatus) {
    startTransition(async () => {
      // Un rejet (réseau coupé, redéploiement) laisserait la carte dans une colonne que la base ignore : il suit le chemin d'échec.
      const result = await setWorkstreamStatusAction(row.id, status).catch(() => null)
      if (!result?.ok) {
        setResyncKey((key) => key + 1)
        toast.error(MOVE_ERROR_TOASTS[result?.message ?? "unknown_error"])
        return
      }
      toast.success("Chantier déplacé", {
        description: openTasksMessage(status, row.taskProgress),
      })
    })
  }

  return (
    <StatusBoard
      key={resyncKey}
      columns={columns}
      renderCard={renderWorkstreamCard}
      cardLabel={workstreamCardLabel}
      onMove={handleMove}
      onOpen={onOpen}
    />
  )
}
