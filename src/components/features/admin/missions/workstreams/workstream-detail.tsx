import { Fragment, type ReactNode } from "react"

import { headerBadge, type DetailContent } from "@/components/features/admin/detail/DetailDialog"
import { markdownSection } from "@/components/features/admin/detail/detail-sections"
import { BadgeList } from "@/components/features/admin/display/BadgeList"
import { WorkstreamDeliverablesBlock } from "@/components/features/admin/missions/workstreams/WorkstreamDeliverablesBlock"
import { WorkstreamLinksBlock } from "@/components/features/admin/missions/workstreams/WorkstreamLinksBlock"
import { WorkstreamNotesBlock } from "@/components/features/admin/missions/workstreams/WorkstreamNotesBlock"
import { WorkstreamOpenPointsBlock } from "@/components/features/admin/missions/workstreams/WorkstreamOpenPointsBlock"
import { WorkstreamTasksBlock } from "@/components/features/admin/missions/workstreams/WorkstreamTasksBlock"
import { TYPE_ICONS_BY_LABEL } from "@/components/features/admin/missions/workstreams/workstream-columns"
import { formatDays } from "@/lib/crm/opportunities"
import { formatDateOnly } from "@/lib/date-time"
import type { WorkstreamId } from "@/lib/ids"
import { taskProgressLabel } from "@/lib/missions/workstream-view"
import {
  WORKSTREAM_FIELD_LABELS as LABELS,
  WORKSTREAM_PRIORITY_ICONS,
  WORKSTREAM_PRIORITY_LABELS,
  WORKSTREAM_STATUS_ICONS,
  WORKSTREAM_STATUS_LABELS,
  WORKSTREAM_TYPE_LABELS,
} from "@/lib/missions/workstreams"
import type { WorkstreamDetail, WorkstreamRow } from "@/server/queries/workstreams"

interface Context {
  clientName: string
  // « via <ESN> » quand la mission passe par un intermédiaire.
  via: string | null
  // Les chantiers de la mission : les candidats à un lien en sortent.
  rows: readonly WorkstreamRow[]
  onEdit: () => void
  // Ouvre le détail d'un chantier lié, à la suite de celui-ci dans l'historique.
  onOpen: (id: WorkstreamId) => void
}

// « 1 sur 3 » : les points résolus, au format du compte des tâches.
function openPointsLabel({ openPoints, resolvedPoints }: WorkstreamDetail): string | undefined {
  const total = openPoints.length + resolvedPoints.length
  return total > 0 ? taskProgressLabel({ done: resolvedPoints.length, total }) : undefined
}

export function buildWorkstreamDetail(
  detail: WorkstreamDetail,
  { clientName, via, rows, onEdit, onOpen }: Context,
): DetailContent {
  const linkedIds = new Set(detail.links.map((link) => link.id))
  const candidates = rows.filter((row) => row.id !== detail.id && !linkedIds.has(row.id))
  // La clé renouvelle les états des blocs quand le détail passe d'un chantier lié à un autre.
  const blockSection = (
    title: string,
    block: ReactNode,
    meta?: string,
  ): DetailContent["sections"][number] => ({
    title,
    meta,
    rows: [{ value: <Fragment key={detail.id}>{block}</Fragment>, fullWidth: true }],
  })

  return {
    title: detail.title,
    subtitle: via ? `${clientName} · ${via}` : clientName,
    badges: [
      headerBadge(detail.status, WORKSTREAM_STATUS_LABELS, WORKSTREAM_STATUS_ICONS),
      headerBadge(detail.priority, WORKSTREAM_PRIORITY_LABELS, WORKSTREAM_PRIORITY_ICONS),
    ],
    sections: [
      {
        title: "Chantier",
        rows: [
          {
            label: LABELS.types,
            value: (
              <BadgeList
                labels={detail.types.map((type) => WORKSTREAM_TYPE_LABELS[type])}
                noun="types"
                max={Infinity}
                icons={TYPE_ICONS_BY_LABEL}
              />
            ),
          },
          { label: LABELS.estimatedDays, value: formatDays(detail.estimatedDays) },
          { label: LABELS.takenOn, value: formatDateOnly(detail.takenOn) },
        ],
      },
      markdownSection(LABELS.details, detail.details),
      blockSection(
        LABELS.tasks,
        <WorkstreamTasksBlock
          workstreamId={detail.id}
          groups={detail.groups}
          taskGroups={detail.taskGroups}
        />,
        detail.taskProgress.total > 0 ? taskProgressLabel(detail.taskProgress) : undefined,
      ),
      blockSection(
        LABELS.deliverables,
        <WorkstreamDeliverablesBlock
          workstreamId={detail.id}
          groups={detail.groups}
          deliverableGroups={detail.deliverableGroups}
        />,
      ),
      blockSection(
        LABELS.openPoints,
        <WorkstreamOpenPointsBlock
          workstreamId={detail.id}
          openPoints={detail.openPoints}
          resolvedPoints={detail.resolvedPoints}
        />,
        openPointsLabel(detail),
      ),
      // Un fil de notes datées s'allonge : il suit le contenu, avant les fiches rattachées.
      blockSection(
        LABELS.notes,
        <WorkstreamNotesBlock workstreamId={detail.id} notes={detail.notes} />,
      ),
      blockSection(
        LABELS.links,
        <WorkstreamLinksBlock
          workstreamId={detail.id}
          links={detail.links}
          candidates={candidates}
          onOpen={onOpen}
        />,
      ),
    ],
    onEdit,
  }
}
