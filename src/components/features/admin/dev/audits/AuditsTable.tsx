"use client"

import { ShieldCheck } from "lucide-react"
import { useRouter } from "next/navigation"
import { useMemo } from "react"

import { useDevRunThread } from "@/components/features/admin/agents/AgentPanelProvider"
import { ThreadBadge } from "@/components/features/admin/agents/ThreadBadge"
import { auditRunRefOf, auditThreadOf } from "@/components/features/admin/dev/audits/audit-thread"
import { auditKindFacet } from "@/components/features/admin/dev/audits/audit-kind-facet"
import { AUDIT_COLUMN_WIDTHS as WIDTHS } from "@/components/features/admin/dev/audits/audit-table-widths"
import { DeleteAuditDialog } from "@/components/features/admin/dev/audits/DeleteAuditDialog"
import { projectFacet, projectSections } from "@/components/features/admin/dev/project-grouping"
import { runStatusFacet } from "@/components/features/admin/dev/run-status-facet"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import type { EmptyStateContent } from "@/components/features/admin/table/EmptyState"
import { actionsColumn, stackedLinesCell } from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { devAuditPagePath } from "@/lib/admin/routes"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import {
  AUDIT_FIELD_LABELS as LABELS,
  AUDIT_KIND_ICONS,
  AUDIT_NAMES,
  auditDateLabel,
  auditFindingsSummary,
  auditGroupMeta,
  auditNameOf,
} from "@/lib/dev/audits"
import { runStatusOf } from "@/lib/dev/card-runs"
import { sessionProgressOf } from "@/lib/dev/run-progress"
import type { AuditRow } from "@/server/queries/dev-audits"

const EMPTY: EmptyStateContent = {
  icon: ShieldCheck,
  title: "Aucun audit",
  description: "Aucun audit pour le moment. Lancez-en un via le bouton ci-dessus.",
}

const KIND_FACET = auditKindFacet((audit: AuditRow) => audit.kind)

const STATUS_FACET = runStatusFacet("status", LABELS.status, (audit: AuditRow) =>
  runStatusOf(audit.status),
)

const nameOf = ({ kind, project }: AuditRow) => auditNameOf(kind, project.name)

// Badge du run qui ouvre son fil, l'anneau de ses tâches tant qu'il travaille.
function StatusCell({ audit, onOpen }: { audit: AuditRow; onOpen: () => void }) {
  const status = runStatusOf(audit.status)
  const progress = isActiveRunStatus(status) ? sessionProgressOf(audit.tasks) : null

  return (
    <span className="inline-flex items-center gap-2">
      {progress ? (
        <ProgressCircle
          value={progress.done}
          max={progress.total}
          label={progress.label}
          size="sm"
        />
      ) : null}
      <ThreadBadge thread="du run" status={status} onOpen={onOpen} />
    </span>
  )
}

function auditColumns(openThread: (audit: AuditRow) => void): Column<AuditRow>[] {
  return [
    {
      key: "audit",
      header: LABELS.audit,
      width: WIDTHS.audit,
      identity: true,
      sortValue: (audit) => audit.runCreatedAt.getTime(),
      searchValue: (audit) => joinParts(nameOf(audit), auditDateLabel(audit)),
      cell: (audit) => (
        <TitleCell
          title={AUDIT_NAMES[audit.kind]}
          subtitle={auditDateLabel(audit)}
          leading={<GlyphTile icon={AUDIT_KIND_ICONS[audit.kind]} />}
        />
      ),
    },
    {
      key: "status",
      header: LABELS.status,
      width: WIDTHS.status,
      cell: (audit) => (
        <StatusCell
          audit={audit}
          onOpen={() => {
            openThread(audit)
          }}
        />
      ),
    },
    {
      key: "findings",
      header: LABELS.findings,
      width: WIDTHS.findings,
      sortValue: (audit) => audit.findingCount,
      cell: (audit) => stackedLinesCell(auditFindingsSummary(audit)),
    },
    actionsColumn<AuditRow>((audit) => <DeleteAuditDialog audit={audit} />),
  ]
}

interface Props {
  audits: readonly AuditRow[]
  defaultFacetSelections?: Record<string, readonly string[]> | undefined
}

export function AuditsTable({ audits, defaultFacetSelections }: Props) {
  const router = useRouter()
  const { open } = useDevRunThread()

  const columns = useMemo(
    () =>
      auditColumns((audit) => {
        open(auditThreadOf(auditRunRefOf(audit)))
      }),
    [open],
  )
  const facets = useMemo(() => [KIND_FACET, STATUS_FACET, projectFacet(audits)], [audits])
  const sections = useMemo(() => projectSections(audits, auditGroupMeta), [audits])

  return (
    <DataTable
      rows={audits}
      columns={columns}
      getRowId={(audit) => audit.id}
      sections={sections}
      facets={facets}
      {...(defaultFacetSelections && { defaultFacetSelections })}
      searchPlaceholder="Rechercher un audit"
      noun="audit"
      onRowClick={(audit) => {
        router.push(devAuditPagePath(audit.id))
      }}
      rowAriaLabel={(audit) => `Ouvrir la page : ${nameOf(audit)} · ${auditDateLabel(audit)}`}
      empty={EMPTY}
    />
  )
}
