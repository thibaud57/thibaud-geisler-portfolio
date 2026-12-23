import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import {
  headerBadge,
  type DetailContent,
  type DetailRow,
  type DetailSection,
} from "@/components/features/admin/detail/DetailDialog"
import { textSection } from "@/components/features/admin/detail/detail-sections"
import { enumBadge, labelBadge } from "@/components/features/admin/display/badges"
import type { FooterAction } from "@/components/features/admin/display/ActionFooter"
import { ExternalUrl } from "@/components/features/admin/display/ExternalUrl"
import { failureText } from "@/lib/agent-jobs/run-display"
import { formatShortDateTime } from "@/lib/date-time"
import { runStatusOf } from "@/lib/dev/card-runs"
import {
  DEV_CARD_FIELD_LABELS as LABELS,
  DEV_CARD_ORIGIN_LABELS,
  DEV_CARD_STATUS_ICONS,
  DEV_CARD_STATUS_LABELS,
  DEV_CARD_TYPE_ICONS,
  DEV_CARD_TYPE_LABELS,
  devCardRef,
} from "@/lib/dev/dev-cards"
import { githubFileUrl } from "@/lib/dev/dev-projects"
import { DEV_CARD_NO_REPO_MESSAGE } from "@/lib/dev/run-refusals"
import { parseSubprojectRef } from "@/lib/dev/subproject-ref"
import { WORKSTREAM_PRIORITY_ICONS, WORKSTREAM_PRIORITY_LABELS } from "@/lib/missions/workstreams"
import { sentryIssueUrl } from "@/lib/sentry-issue"
import type { DevCardRow } from "@/server/queries/dev-cards"

// Le nom du fichier suffit au lien : son dossier se déduit du libellé de la ligne.
function fileLink(label: string, repo: string, path: string): DetailRow {
  return {
    label,
    value: (
      <ExternalUrl url={githubFileUrl(repo, path)}>
        {path.slice(path.lastIndexOf("/") + 1)}
      </ExternalUrl>
    ),
  }
}

function linkRows({ subproject, sentryIssue, project: { repo } }: DevCardRow): DetailRow[] {
  const files = subproject && repo ? { repo, ...parseSubprojectRef(subproject) } : null
  return [
    ...(files
      ? [fileLink("Spec", files.repo, files.specPath), fileLink("Plan", files.repo, files.planPath)]
      : []),
    ...(sentryIssue
      ? [
          {
            label: LABELS.sentryIssue,
            value: <ExternalUrl url={sentryIssueUrl(sentryIssue)}>{sentryIssue}</ExternalUrl>,
          },
        ]
      : []),
  ]
}

function runValue({ status, failureReason, quotaResetsAt }: NonNullable<DevCardRow["run"]>) {
  const badge = <RunStatusBadge status={runStatusOf(status)} />
  if (status !== "FAILED") return badge
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {badge}
      <span className="text-muted-foreground">{failureText(failureReason, quotaResetsAt)}</span>
    </span>
  )
}

// Sans run, la ligne dit pourquoi la carte n'en lancera pas.
function runRow({ run, launch }: DevCardRow): DetailRow {
  const without = launch.kind === "blocked" ? DEV_CARD_NO_REPO_MESSAGE : null
  return { label: LABELS.run, value: run ? runValue(run) : without }
}

export function buildDevCardDetail(
  card: DevCardRow,
  { onEdit, actions }: { onEdit: () => void; actions: readonly FooterAction[] },
): DetailContent {
  const links = linkRows(card)
  const linkSection: DetailSection[] = links.length > 0 ? [{ title: "Liens", rows: links }] : []

  return {
    title: card.title,
    subtitle: `${devCardRef(card.number)} · ${card.project.name}`,
    badges: [
      headerBadge(card.status, DEV_CARD_STATUS_LABELS, DEV_CARD_STATUS_ICONS),
      headerBadge(card.type, DEV_CARD_TYPE_LABELS, DEV_CARD_TYPE_ICONS),
    ],
    sections: [
      {
        rows: [
          runRow(card),
          {
            label: LABELS.priority,
            value: enumBadge(card.priority, WORKSTREAM_PRIORITY_LABELS, WORKSTREAM_PRIORITY_ICONS),
          },
          { label: LABELS.origin, value: labelBadge(DEV_CARD_ORIGIN_LABELS[card.origin]) },
          { label: LABELS.updatedAt, value: formatShortDateTime(card.updatedAt) },
          // Sans dépôt, aucun fichier à ouvrir : la référence reste lisible en texte.
          ...(card.subproject && !card.project.repo
            ? [{ label: LABELS.subproject, value: card.subproject }]
            : []),
        ],
      },
      ...linkSection,
      textSection(LABELS.notes, card.notes, { preserveLines: true }),
    ],
    onEdit,
    actions,
  }
}
