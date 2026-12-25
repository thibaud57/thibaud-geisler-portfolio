import type { ReactNode } from "react"

import { RunProgressList } from "@/components/features/admin/agents/RunProgressList"
import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import { ThreadBadge } from "@/components/features/admin/agents/ThreadBadge"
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
import { InlineRecordButton } from "@/components/features/admin/display/record-links"
import { standaloneFailureText } from "@/lib/agent-jobs/run-display"
import { formatShortDateTime } from "@/lib/date-time"
import { runStatusOf } from "@/lib/dev/card-runs"
import { progressOf } from "@/lib/dev/run-progress"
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
import { pullRequestLabel } from "@/lib/dev/pull-requests"
import { DEV_CARD_NO_REPO_MESSAGE } from "@/lib/dev/run-refusals"
import { SPEC_SESSION_FIELD_LABELS } from "@/lib/dev/spec-sessions"
import { parseSubprojectRef } from "@/lib/dev/subproject-ref"
import { taskProgressLabel } from "@/lib/missions/workstream-view"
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

function linkRows({
  subproject,
  sentryIssue,
  pullRequest,
  project: { repo },
}: DevCardRow): DetailRow[] {
  const files = subproject && repo ? { repo, ...parseSubprojectRef(subproject) } : null
  return [
    ...(files
      ? [fileLink("Spec", files.repo, files.specPath), fileLink("Plan", files.repo, files.planPath)]
      : []),
    ...(pullRequest
      ? [
          {
            label: LABELS.pullRequest,
            value: <ExternalUrl url={pullRequest.url}>{pullRequestLabel(pullRequest)}</ExternalUrl>,
          },
        ]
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

// Un badge d'état et ce qui le précise, sur une ligne.
function statusLine(badge: ReactNode, detail: ReactNode) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {badge}
      {detail}
    </span>
  )
}

function runValue(
  { status, failureReason, quotaResetsAt }: NonNullable<DevCardRow["run"]>,
  onOpenThread: () => void,
) {
  const badge = <ThreadBadge thread="du run" status={runStatusOf(status)} onOpen={onOpenThread} />
  if (status !== "FAILED") return badge
  return statusLine(
    badge,
    <span className="text-muted-foreground">
      {standaloneFailureText(failureReason, quotaResetsAt)}
    </span>,
  )
}

// Sans run, la ligne dit pourquoi la carte n'en lancera pas.
function runRow({ run, launch }: DevCardRow, onOpenThread: () => void): DetailRow {
  const without = launch.kind === "blocked" ? DEV_CARD_NO_REPO_MESSAGE : null
  return { label: LABELS.run, value: run ? runValue(run, onOpenThread) : without }
}

// La spec rapide en cours de la carte, à part de son run. Sans page de session, son titre ouvre son fil.
function sessionRows({ session }: DevCardRow, onOpenThread: () => void): DetailRow[] {
  if (session === null) return []
  return [
    {
      label: SPEC_SESSION_FIELD_LABELS.session,
      value: statusLine(
        <RunStatusBadge status={runStatusOf(session.status)} />,
        <InlineRecordButton onClick={onOpenThread}>{session.title}</InlineRecordButton>,
      ),
    },
  ]
}

function progressSections({ tasks }: DevCardRow): DetailSection[] {
  if (tasks === null) return []
  return [
    {
      title: "Avancement",
      meta: taskProgressLabel(progressOf(tasks)),
      rows: [{ value: <RunProgressList tasks={tasks} />, fullWidth: true }],
    },
  ]
}

interface Handlers {
  onEdit: () => void
  onOpenThread: () => void
  onOpenSessionThread: () => void
  actions: readonly FooterAction[]
}

export function buildDevCardDetail(
  card: DevCardRow,
  { onEdit, onOpenThread, onOpenSessionThread, actions }: Handlers,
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
          runRow(card, onOpenThread),
          ...sessionRows(card, onOpenSessionThread),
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
      ...progressSections(card),
    ],
    onEdit,
    actions,
  }
}
