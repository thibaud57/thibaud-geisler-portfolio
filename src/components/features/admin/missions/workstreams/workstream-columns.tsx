import type { ComponentProps } from "react"

import type { TableCardColumn } from "@/components/features/admin/detail/TableCard"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { DeleteWorkstreamDialog } from "@/components/features/admin/missions/workstreams/DeleteWorkstreamDialog"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import { iconsByLabel } from "@/components/features/admin/table/table-cells"
import { Badge } from "@/components/ui/badge"
import { WorkstreamType } from "@/generated/prisma/browser"
import { ACTIONS_COLUMN_WIDTH } from "@/lib/admin/table-widths"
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
  takenOn: 96,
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

export function workstreamColumns<T extends WorkstreamRow>({
  onEdit,
}: {
  onEdit: (row: T) => void
}): TableCardColumn<T>[] {
  return [
    {
      key: "title",
      header: LABELS.title,
      width: WIDTHS.title,
      cell: (row) => (
        <div className="flex items-center gap-2" style={{ maxWidth: WIDTHS.title }}>
          <TruncateTooltip className="min-w-0 font-medium">{row.title}</TruncateTooltip>
          {row.openPointsCount > 0 ? <OpenPointsBadge count={row.openPointsCount} /> : null}
        </div>
      ),
    },
    {
      key: "status",
      header: LABELS.status,
      width: WIDTHS.status,
      cell: (row) => (
        <EnumBadge
          label={WORKSTREAM_STATUS_LABELS[row.status]}
          icon={WORKSTREAM_STATUS_ICONS[row.status]}
        />
      ),
    },
    {
      key: "priority",
      header: LABELS.priority,
      width: WIDTHS.priority,
      cell: (row) => (
        <EnumBadge
          label={WORKSTREAM_PRIORITY_LABELS[row.priority]}
          icon={WORKSTREAM_PRIORITY_ICONS[row.priority]}
        />
      ),
    },
    {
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
    {
      key: "tasks",
      header: LABELS.tasks,
      width: WIDTHS.tasks,
      align: "end",
      cell: (row) => <TaskProgressCircle progress={row.taskProgress} />,
    },
    {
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
    {
      key: "takenOn",
      header: LABELS.takenOn,
      width: WIDTHS.takenOn,
      cell: (row) => (
        <span className="text-muted-foreground tabular-nums">{formatDateOnly(row.takenOn)}</span>
      ),
    },
    {
      key: "actions",
      header: LABELS.actions,
      width: ACTIONS_COLUMN_WIDTH,
      align: "end",
      rowActions: true,
      cell: (row) => (
        <span className="inline-flex">
          <EditRowButton
            label={`Modifier ${row.title}`}
            onClick={() => {
              onEdit(row)
            }}
          />
          <DeleteWorkstreamDialog workstream={row} />
        </span>
      ),
    },
  ]
}
