import { Columns3 } from "lucide-react"

import { RunGlyph } from "@/components/features/admin/agents/RunGlyph"
import { DeleteDevCardDialog } from "@/components/features/admin/dev/cards/DeleteDevCardDialog"
import { DEV_CARD_COLUMN_WIDTHS as WIDTHS } from "@/components/features/admin/dev/cards/dev-card-table-widths"
import { enumBadge } from "@/components/features/admin/display/badges"
import { ExternalUrl } from "@/components/features/admin/display/ExternalUrl"
import type { Column } from "@/components/features/admin/table/DataTable"
import { EditRowButton } from "@/components/features/admin/table/EditRowButton"
import type { EmptyStateContent } from "@/components/features/admin/table/EmptyState"
import {
  actionsColumn,
  dateTimeCell,
  enumFacet,
  truncatedCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { DevRunStatus } from "@/generated/prisma/browser"
import type { Facet } from "@/lib/admin/facets"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { DEV_RUN_TYPE_LABELS, runStatusOf } from "@/lib/dev/card-runs"
import {
  DEV_CARD_FIELD_LABELS as LABELS,
  DEV_CARD_PRIORITIES,
  DEV_CARD_STATUS_ICONS,
  DEV_CARD_STATUS_LABELS,
  DEV_CARD_STATUSES,
  DEV_CARD_TYPE_ICONS,
  DEV_CARD_TYPE_LABELS,
  DEV_CARD_TYPES,
  devCardRef,
} from "@/lib/dev/dev-cards"
import { pullRequestRef } from "@/lib/dev/pull-requests"
import { WORKSTREAM_PRIORITY_ICONS, WORKSTREAM_PRIORITY_LABELS } from "@/lib/missions/workstreams"
import type { DevCardRow } from "@/server/queries/dev-cards"

export const DEV_CARDS_EMPTY: EmptyStateContent = {
  icon: Columns3,
  title: "Aucune carte",
  description: "Aucune carte pour le moment. Créez-en une via le bouton ci-dessus.",
}

// Le board et le journal cherchent sur la même chaîne.
export const devCardSearchText = (card: DevCardRow): string =>
  `${card.title} ${devCardRef(card.number)}`

// Le statut du run d'une carte, au vocabulaire des badges et des glyphes.
export const devCardRunStatus = ({ run }: DevCardRow) => run && runStatusOf(run.status)

const runGlyph = ({ run }: DevCardRow) => (
  <RunGlyph
    run={run && { label: DEV_RUN_TYPE_LABELS[run.type], status: runStatusOf(run.status) }}
  />
)

// Nommées une à une : chaque table compose les siennes.
export function devCardColumns({ onEdit }: { onEdit: (card: DevCardRow) => void }) {
  return {
    card: {
      key: "card",
      header: LABELS.card,
      width: WIDTHS.card,
      identity: true,
      sortValue: (card) => card.title,
      searchValue: devCardSearchText,
      cell: (card) => (
        <TitleCell title={card.title} subtitle={devCardRef(card.number)} status={runGlyph(card)} />
      ),
    },
    project: {
      key: "project",
      header: LABELS.projectId,
      width: WIDTHS.project,
      sortValue: (card) => card.project.name,
      cell: (card) => truncatedCell(card.project.name),
    },
    type: {
      key: "type",
      header: LABELS.type,
      width: WIDTHS.type,
      cell: (card) => enumBadge(card.type, DEV_CARD_TYPE_LABELS, DEV_CARD_TYPE_ICONS),
    },
    priority: {
      key: "priority",
      header: LABELS.priority,
      width: WIDTHS.priority,
      sortValue: (card) => DEV_CARD_PRIORITIES.indexOf(card.priority),
      cell: (card) =>
        enumBadge(card.priority, WORKSTREAM_PRIORITY_LABELS, WORKSTREAM_PRIORITY_ICONS),
    },
    status: {
      key: "status",
      header: LABELS.status,
      width: WIDTHS.status,
      cell: (card) => enumBadge(card.status, DEV_CARD_STATUS_LABELS, DEV_CARD_STATUS_ICONS),
    },
    pullRequest: {
      key: "pullRequest",
      header: "PR",
      width: WIDTHS.pullRequest,
      className: "tabular-nums",
      cell: ({ pullRequest }) =>
        pullRequest && (
          <ExternalUrl url={pullRequest.url}>{pullRequestRef(pullRequest)}</ExternalUrl>
        ),
    },
    updatedAt: {
      key: "updatedAt",
      header: LABELS.updatedAt,
      width: WIDTHS.updatedAt,
      className: "tabular-nums",
      sortValue: (card) => card.updatedAt.getTime(),
      cell: (card) => dateTimeCell(card.updatedAt),
    },
    notes: {
      key: "notes",
      header: LABELS.notes,
      width: WIDTHS.notes,
      className: "text-muted-foreground",
      cell: (card) => truncatedCell(card.notes),
    },
    actions: actionsColumn<DevCardRow>((card) => (
      <>
        <EditRowButton
          label={`Modifier ${card.title}`}
          onClick={() => {
            onEdit(card)
          }}
        />
        <DeleteDevCardDialog card={card} />
      </>
    )),
  } satisfies Record<string, Column<DevCardRow>>
}

// Les projets des cartes reçues, archivés compris : les options du formulaire ne les portent pas.
export function devCardProjectFacet(cards: readonly DevCardRow[]): Facet<DevCardRow, "project"> {
  const projects = new Map(cards.map(({ project }) => [project.id, project.name]))
  return {
    key: "project",
    label: LABELS.projectId,
    options: Array.from(projects, ([value, label]) => ({ value, label })).toSorted((a, b) =>
      a.label.localeCompare(b.label, "fr"),
    ),
    values: (card) => [card.project.id],
  }
}

export const DEV_CARD_TYPE_FACET: Facet<DevCardRow, "type"> = enumFacet(
  "type",
  LABELS.type,
  DEV_CARD_TYPES,
  DEV_CARD_TYPE_LABELS,
  (card: DevCardRow) => card.type,
)

export const DEV_CARD_PRIORITY_FACET: Facet<DevCardRow, "priority"> = enumFacet(
  "priority",
  LABELS.priority,
  DEV_CARD_PRIORITIES,
  WORKSTREAM_PRIORITY_LABELS,
  (card: DevCardRow) => card.priority,
)

export const DEV_CARD_STATUS_FACET: Facet<DevCardRow, "status"> = enumFacet(
  "status",
  LABELS.status,
  DEV_CARD_STATUSES,
  DEV_CARD_STATUS_LABELS,
  (card: DevCardRow) => card.status,
)

export const DEV_CARD_RUN_FACET: Facet<DevCardRow, "run"> = enumFacet(
  "run",
  LABELS.run,
  Object.values(DevRunStatus).map(runStatusOf),
  RUN_STATUS_LABELS,
  devCardRunStatus,
)
