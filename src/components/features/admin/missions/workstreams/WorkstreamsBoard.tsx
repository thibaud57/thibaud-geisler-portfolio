"use client"

import { useMemo } from "react"

import { BoardCardContent } from "@/components/features/admin/board/BoardCardContent"
import { StatusBoard } from "@/components/features/admin/board/StatusBoard"
import { useStatusMove } from "@/components/features/admin/board/use-status-move"
import {
  OpenPointsBadge,
  TaskProgressCircle,
} from "@/components/features/admin/missions/workstreams/workstream-columns"
import type { WorkstreamStatus } from "@/generated/prisma/client"
import { WORKSTREAM_GONE_TOAST } from "@/lib/admin/toasts"
import { formatDays } from "@/lib/crm/opportunities"
import { formatDateOnly } from "@/lib/date-time"
import { boardColumns, openTasksMessage } from "@/lib/missions/workstream-view"
import {
  WORKSTREAM_PRIORITY_LABELS,
  WORKSTREAM_STATUS_ICONS,
  WORKSTREAM_STATUS_LABELS,
  WORKSTREAM_TYPE_LABELS,
} from "@/lib/missions/workstreams"
import { setWorkstreamStatusAction } from "@/server/actions/workstreams"
import type { WorkstreamRow } from "@/server/queries/workstreams"

function renderWorkstreamCard(row: WorkstreamRow) {
  return (
    <BoardCardContent
      title={row.title}
      priority={row.priority}
      subtitle={row.types.map((type) => WORKSTREAM_TYPE_LABELS[type]).join(" · ")}
      footerStart={formatDateOnly(row.takenOn)}
      footerEnd={
        <>
          {row.openPointsCount > 0 ? <OpenPointsBadge count={row.openPointsCount} /> : null}
          <TaskProgressCircle progress={row.taskProgress} size="sm" />
          {row.estimatedDays === null ? null : formatDays(row.estimatedDays)}
        </>
      }
    />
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
  const { resyncKey, handleMove } = useStatusMove({
    move: setWorkstreamStatusAction,
    errorToasts: { workstream_not_found: WORKSTREAM_GONE_TOAST },
    successToast: (row: T, status: WorkstreamStatus) => ({
      title: "Chantier déplacé",
      description: openTasksMessage(status, row.taskProgress),
    }),
  })

  const columns = useMemo(
    () =>
      boardColumns(rows).map(({ status, items }) => ({
        status,
        label: WORKSTREAM_STATUS_LABELS[status],
        icon: WORKSTREAM_STATUS_ICONS[status],
        items,
      })),
    [rows],
  )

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
