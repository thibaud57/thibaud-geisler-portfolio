"use client"

import { FilePenLine } from "lucide-react"
import { useRouter } from "next/navigation"
import { useMemo } from "react"

import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import { projectFacet, projectSections } from "@/components/features/admin/dev/project-grouping"
import { runStatusFacet } from "@/components/features/admin/dev/run-status-facet"
import { SPEC_SESSION_COLUMN_WIDTHS as WIDTHS } from "@/components/features/admin/dev/specs/spec-session-table-widths"
import { enumBadge } from "@/components/features/admin/display/badges"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import type { EmptyStateContent } from "@/components/features/admin/table/EmptyState"
import {
  dateTimeCell,
  enumFacet,
  stackedLinesCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { devSpecSessionPath } from "@/lib/admin/routes"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { runStatusOf } from "@/lib/dev/card-runs"
import { pullRequestName } from "@/lib/dev/pull-requests"
import {
  sessionGroupMeta,
  SPEC_SESSION_FIELD_LABELS as LABELS,
  SPEC_SESSION_ICONS,
  SPEC_SESSION_TYPE_LABELS,
  SPEC_SESSION_TYPES,
} from "@/lib/dev/spec-sessions"
import { countOf } from "@/lib/text"
import type { SpecSessionRow } from "@/server/queries/dev-spec-sessions"

const EMPTY: EmptyStateContent = {
  icon: FilePenLine,
  title: "Aucune session",
  description: "Aucune session pour le moment. Lancez-en une via le bouton ci-dessus.",
}

const TYPE_FACET = enumFacet(
  "type",
  LABELS.type,
  SPEC_SESSION_TYPES,
  SPEC_SESSION_TYPE_LABELS,
  (session: SpecSessionRow) => session.type,
)

const STATUS_FACET = runStatusFacet("status", LABELS.status, (session: SpecSessionRow) =>
  runStatusOf(session.status),
)

const COLUMNS: Column<SpecSessionRow>[] = [
  {
    key: "session",
    header: LABELS.session,
    width: WIDTHS.session,
    identity: true,
    sortValue: (session) => session.title,
    searchValue: (session) => joinParts(session.title, session.feature),
    cell: (session) => (
      <TitleCell
        title={session.title}
        // Le titre d'un découpage est déjà sa feature.
        subtitle={session.type === "DECOUPAGE" ? undefined : session.feature}
        leading={<GlyphTile icon={SPEC_SESSION_ICONS[session.type]} />}
      />
    ),
  },
  {
    key: "type",
    header: LABELS.type,
    width: WIDTHS.type,
    cell: (session) => enumBadge(session.type, SPEC_SESSION_TYPE_LABELS, SPEC_SESSION_ICONS),
  },
  {
    key: "updatedAt",
    header: LABELS.updatedAt,
    width: WIDTHS.updatedAt,
    sortValue: (session) => session.updatedAt.getTime(),
    cell: (session) => dateTimeCell(session.updatedAt),
  },
  {
    key: "status",
    header: LABELS.status,
    width: WIDTHS.status,
    cell: (session) => <RunStatusBadge status={runStatusOf(session.status)} />,
  },
  {
    key: "result",
    header: LABELS.result,
    width: WIDTHS.result,
    cell: ({ pullRequest, cardCount }) =>
      stackedLinesCell(
        pullRequest && {
          primary: pullRequestName(pullRequest),
          secondary: cardCount > 0 ? countOf(cardCount, "carte") : null,
        },
      ),
  },
]

interface Props {
  sessions: readonly SpecSessionRow[]
  defaultFacetSelections?: Record<string, readonly string[]> | undefined
}

export function SpecSessionsTable({ sessions, defaultFacetSelections }: Props) {
  const router = useRouter()

  const facets = useMemo(() => [TYPE_FACET, STATUS_FACET, projectFacet(sessions)], [sessions])
  const sections = useMemo(() => projectSections(sessions, sessionGroupMeta), [sessions])

  return (
    <DataTable
      rows={sessions}
      columns={COLUMNS}
      getRowId={(session) => session.id}
      sections={sections}
      facets={facets}
      {...(defaultFacetSelections && { defaultFacetSelections })}
      searchPlaceholder="Rechercher une session"
      noun="session"
      onRowClick={(session) => {
        router.push(devSpecSessionPath(session.id))
      }}
      rowAriaLabel={({ type, title }) =>
        `Ouvrir la page : ${joinParts(SPEC_SESSION_TYPE_LABELS[type], title)}`
      }
      empty={EMPTY}
    />
  )
}
