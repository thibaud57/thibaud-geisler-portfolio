import type { ComponentProps } from "react"

import {
  rowActionsColumn,
  type TableCardColumn,
} from "@/components/features/admin/detail/TableCard"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { enumBadge } from "@/components/features/admin/display/badges"
import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { DeleteWorkstreamDialog } from "@/components/features/admin/missions/workstreams/DeleteWorkstreamDialog"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { iconsByLabel } from "@/components/features/admin/table/table-cells"
import { Badge } from "@/components/ui/badge"
import { WorkstreamType } from "@/generated/prisma/browser"
import { formatDays } from "@/lib/crm/opportunities"
import { formatDateOnly } from "@/lib/date-time"
import { taskProgressLabel } from "@/lib/missions/workstream-view"
import {
  OPEN_POINT_ICON as OpenPointIcon,
  WORKSTREAM_FIELD_LABELS as LABELS,
  WORKSTREAM_PRIORITY_ICONS,
  WORKSTREAM_PRIORITY_LABELS,
  WORKSTREAM_STATUS_ICONS,
  WORKSTREAM_STATUS_LABELS,
  WORKSTREAM_TYPE_ICONS,
  WORKSTREAM_TYPE_LABELS,
} from "@/lib/missions/workstreams"
import type { WorkstreamRow } from "@/server/queries/workstreams"

const WIDTHS = {
  // Se tronque avec son infobulle, la pastille des points ouverts à sa suite.
  title: 224,
  status: 120,
  priority: 112,
  types: 216,
  tasks: 80,
  estimate: 88,
  takenOn: 128,
} as const

// `BadgeList` retrouve le glyphe d'un type par son libellé.
export const TYPE_ICONS_BY_LABEL = iconsByLabel(
  Object.values(WorkstreamType),
  WORKSTREAM_TYPE_LABELS,
  WORKSTREAM_TYPE_ICONS,
)

export function OpenPointsBadge({ count }: { count: number }) {
  return (
    <Badge variant="outline" className="shrink-0 text-warning">
      <OpenPointIcon aria-hidden data-icon="inline-start" />
      {count}
      <span className="sr-only">{count > 1 ? "points ouverts" : "point ouvert"}</span>
    </Badge>
  )
}

// Sans tâche, aucun anneau : la cellule de table pose alors son `EmptyValue`.
export function TaskProgressCircle({
  progress,
  size,
}: {
  progress: WorkstreamRow["taskProgress"]
  size?: ComponentProps<typeof ProgressCircle>["size"]
}) {
  if (progress.total === 0) return null
  return (
    <ProgressCircle
      value={progress.done}
      max={progress.total}
      label={`Tâches : ${taskProgressLabel(progress)}`}
      size={size}
    />
  )
}

// Ce que la fiche d'une expérience reprend d'un chantier, en lecture.
export function workstreamReadColumns<T extends WorkstreamRow>(): TableCardColumn<T>[] {
  const { title, status, takenOn } = workstreamDataColumns<T>()
  return [title, status, takenOn]
}

export function workstreamColumns<T extends WorkstreamRow>({
  onEdit,
}: {
  onEdit: (row: T) => void
}): TableCardColumn<T>[] {
  return [
    ...Object.values(workstreamDataColumns<T>()),
    rowActionsColumn((row) => (
      <>
        <EditRowButton
          label={`Modifier ${row.title}`}
          onClick={() => {
            onEdit(row)
          }}
        />
        <DeleteWorkstreamDialog workstream={row} />
      </>
    )),
  ]
}

function workstreamDataColumns<T extends WorkstreamRow>() {
  return {
    title: {
      key: "title",
      header: LABELS.title,
      width: WIDTHS.title,
      cell: (row) => (
        <div className="flex items-center gap-2">
          <TruncateTooltip className="min-w-0 font-medium">{row.title}</TruncateTooltip>
          {row.openPointsCount > 0 ? <OpenPointsBadge count={row.openPointsCount} /> : null}
        </div>
      ),
    },
    status: {
      key: "status",
      header: LABELS.status,
      width: WIDTHS.status,
      cell: (row) => enumBadge(row.status, WORKSTREAM_STATUS_LABELS, WORKSTREAM_STATUS_ICONS),
    },
    priority: {
      key: "priority",
      header: LABELS.priority,
      width: WIDTHS.priority,
      cell: (row) => enumBadge(row.priority, WORKSTREAM_PRIORITY_LABELS, WORKSTREAM_PRIORITY_ICONS),
    },
    types: {
      key: "types",
      header: LABELS.types,
      width: WIDTHS.types,
      cell: (row) => (
        <BadgeList
          labels={row.types.map((type) => WORKSTREAM_TYPE_LABELS[type])}
          noun="types"
          icons={TYPE_ICONS_BY_LABEL}
        />
      ),
    },
    tasks: {
      key: "tasks",
      header: LABELS.tasks,
      width: WIDTHS.tasks,
      align: "end",
      cell: (row) => <TaskProgressCircle progress={row.taskProgress} />,
    },
    estimate: {
      key: "estimate",
      header: LABELS.estimatedDays,
      width: WIDTHS.estimate,
      align: "end",
      cell: (row) =>
        row.estimatedDays === null ? null : (
          <span className="text-muted-foreground tabular-nums">
            {formatDays(row.estimatedDays)}
          </span>
        ),
    },
    takenOn: {
      key: "takenOn",
      header: LABELS.takenOn,
      width: WIDTHS.takenOn,
      cell: (row) => (
        <span className="text-muted-foreground tabular-nums">{formatDateOnly(row.takenOn)}</span>
      ),
    },
  } satisfies Record<string, TableCardColumn<T>>
}
