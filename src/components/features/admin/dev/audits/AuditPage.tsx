"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Columns3, ListTodo, RotateCcw, ShieldCheck } from "lucide-react"

import { useDevRunThread } from "@/components/features/admin/agents/AgentPanelProvider"
import { RunProgressList } from "@/components/features/admin/agents/RunProgressList"
import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import { StopRunDialog } from "@/components/features/admin/agents/StopRunDialog"
import { ThreadBadge } from "@/components/features/admin/agents/ThreadBadge"
import { TraceEntry, TRACE_WRAP } from "@/components/features/admin/agents/TraceEntry"
import { stopRunAction } from "@/components/features/admin/agents/use-job-row-actions"
import { auditRunRefOf, auditThreadOf } from "@/components/features/admin/dev/audits/audit-thread"
import { AUDIT_PAGE_FINDING_WIDTH } from "@/components/features/admin/dev/audits/audit-table-widths"
import {
  findingColumns,
  findingTitleCell,
} from "@/components/features/admin/dev/audits/finding-columns"
import { useFindingDetail } from "@/components/features/admin/dev/audits/use-finding-detail"
import { useRelaunchAudit } from "@/components/features/admin/dev/audits/use-relaunch-audit"
import { CardHeading } from "@/components/features/admin/detail/CardHeading"
import { TableCard } from "@/components/features/admin/detail/TableCard"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import {
  HeaderSubtitle,
  RecordPageHeader,
} from "@/components/features/admin/display/RecordPageHeader"
import { FormColumns } from "@/components/features/admin/form/FormColumns"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Trace } from "@/components/ui/trace"
import { devAuditPagePath } from "@/lib/admin/routes"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { formatShortDateTime } from "@/lib/date-time"
import {
  AUDIT_KIND_ICONS,
  AUDIT_NAMES,
  AUDIT_STOP_TEXTS,
  auditEmptyStateOf,
  auditProgressText,
  auditResultOf,
  DEV_FINDING_FIELD_LABELS as LABELS,
} from "@/lib/dev/audits"
import { runStatusOf } from "@/lib/dev/card-runs"
import type { SyncedDevAudit } from "@/server/dev/dev-runs"
import type { AuditPageData } from "@/server/queries/dev-audits"

// Badge du run, et son seul geste : l'arrêter tant qu'il tourne, en relancer un sinon.
function AuditHeader({ audit, runKept }: Pick<SyncedDevAudit, "audit" | "runKept">) {
  const router = useRouter()
  const { open } = useDevRunThread()
  const [launchKeys] = useState(createIdempotencyKeys)
  const relaunch = useRelaunchAudit(launchKeys)
  const [stopping, setStopping] = useState(false)

  const status = runStatusOf(audit.status)
  const run = auditRunRefOf(audit)
  const thread = auditThreadOf(run)
  const relaunchAndFollow = async () => {
    const id = await relaunch(run)
    if (id !== null) router.push(devAuditPagePath(id))
  }
  const action = isActiveRunStatus(status)
    ? stopRunAction(() => {
        setStopping(true)
      })
    : ({
        label: "Relancer",
        icon: RotateCcw,
        variant: "outline",
        onClick: () => void relaunchAndFollow(),
      } as const)

  return (
    <>
      <RecordPageHeader
        leading={<GlyphTile icon={AUDIT_KIND_ICONS[audit.kind]} size="lg" />}
        title={AUDIT_NAMES[audit.kind]}
        badges={
          // Run purgé chez agent-os : plus de fil à ouvrir.
          runKept ? (
            <ThreadBadge
              thread="du run"
              status={status}
              onOpen={() => {
                open(thread)
              }}
            />
          ) : (
            <RunStatusBadge status={status} />
          )
        }
        subtitle={
          <HeaderSubtitle>
            {joinParts(audit.project.name, formatShortDateTime(audit.runCreatedAt))}
          </HeaderSubtitle>
        }
        actions={
          <Button type="button" variant={action.variant} size="sm" onClick={action.onClick}>
            <action.icon />
            <CompactLabel>{action.label}</CompactLabel>
          </Button>
        }
      />
      <StopRunDialog
        target={stopping ? { runId: audit.runId, name: thread.name } : null}
        {...AUDIT_STOP_TEXTS}
        onClose={() => {
          setStopping(false)
        }}
      />
    </>
  )
}

function FindingsCard({ audit, runKept }: Pick<SyncedDevAudit, "audit" | "runKept">) {
  const { openDetail, openEdit, dialogs } = useFindingDetail(audit.findings)
  const { severity, state, card } = findingColumns({ onEdit: openEdit })

  return (
    <>
      <TableCard
        title="Constats"
        description="Du plus grave au moins grave."
        noun="constat"
        columns={[
          {
            key: "finding",
            header: LABELS.finding,
            width: AUDIT_PAGE_FINDING_WIDTH,
            cell: (finding) => findingTitleCell(finding),
          },
          severity,
          state,
          card,
        ]}
        rows={audit.findings}
        getRowId={(finding) => finding.id}
        onRowClick={openDetail}
        rowLabel={(finding) => finding.title}
        empty={{ icon: ShieldCheck, ...auditEmptyStateOf({ ...audit, runKept }) }}
      />
      {dialogs}
    </>
  )
}

function ResultCard({ findings }: Pick<AuditPageData, "findings">) {
  const counts = auditResultOf(findings)

  return (
    <Card size="sm">
      <CardHeading title="Résultat" />
      <CardContent>
        <Trace>
          <TraceEntry
            icon={ListTodo}
            title={counts.findings ?? "Constats"}
            status={counts.findings === null ? "pending" : undefined}
            durationMs={null}
            // Les comptes par gravité ne se tronquent pas
            className={TRACE_WRAP}
          />
          <TraceEntry
            icon={Columns3}
            title={counts.cards ?? "Aucune carte créée"}
            status={counts.cards === null ? "pending" : undefined}
            durationMs={null}
          />
        </Trace>
      </CardContent>
    </Card>
  )
}

export function AuditPage({ audit, runKept, tasks }: SyncedDevAudit) {
  return (
    <>
      <AuditHeader audit={audit} runKept={runKept} />
      <FormColumns
        main={<FindingsCard audit={audit} runKept={runKept} />}
        aside={
          <>
            {tasks === null ? null : (
              <Card size="sm">
                <CardHeading title="Avancement" description={auditProgressText(audit)} />
                <CardContent>
                  <RunProgressList tasks={tasks} />
                </CardContent>
              </Card>
            )}
            <ResultCard findings={audit.findings} />
          </>
        }
      />
    </>
  )
}
