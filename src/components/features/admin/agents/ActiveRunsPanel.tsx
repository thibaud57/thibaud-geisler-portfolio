"use client"

import { RotateCcw } from "lucide-react"
import { useRouter } from "next/navigation"

import { useDevRunThread } from "@/components/features/admin/agents/AgentPanelProvider"
import type { OpenDevRun } from "@/components/features/admin/agents/DevRunThread"
import { RunGlyph } from "@/components/features/admin/agents/RunGlyph"
import { useOpenJobThread } from "@/components/features/admin/agents/use-job-row-actions"
import { useLaunchJob } from "@/components/features/admin/agents/use-launch-job"
import { auditThreadOf } from "@/components/features/admin/dev/audits/audit-thread"
import { useRelaunchAudit } from "@/components/features/admin/dev/audits/use-relaunch-audit"
import { devCardThreadOf } from "@/components/features/admin/dev/cards/dev-card-thread"
import { useRetryDevCardRun } from "@/components/features/admin/dev/cards/use-retry-dev-card-run"
import { useRetrySpecSession } from "@/components/features/admin/dev/specs/use-retry-spec-session"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { Button } from "@/components/ui/button"
import { devSpecSessionPath } from "@/lib/admin/routes"
import {
  panelRuns,
  relaunchOf,
  type ActiveAuditRun,
  type ActiveCardRun,
  type ActiveDevRun,
  type ActiveJobRun,
  type ActiveRun,
  type Relaunch,
} from "@/lib/agent-jobs/active-runs"
import type { IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { JOB_LABELS, joinParts } from "@/lib/agent-jobs/jobs"
import { assertNever } from "@/lib/assert-never"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { AUDIT_RUN_LABEL, auditNameOf } from "@/lib/dev/audits"
import { DEV_RUN_TYPE_LABELS } from "@/lib/dev/card-runs"
import { devCardRef } from "@/lib/dev/dev-cards"
import { SPEC_SESSION_TYPE_LABELS } from "@/lib/dev/spec-sessions"
import {
  launchCompanyJob,
  launchLeadJob,
  launchMissionJob,
  launchPageJob,
} from "@/server/actions/agent-jobs"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

type Launch = (idempotencyKey: string) => Promise<JobActionResult<{ runId: string }>>

function launcherOf(relaunch: Relaunch): Launch {
  switch (relaunch.kind) {
    case "company":
      return (key) => launchCompanyJob(relaunch.job, relaunch.companyId, key)
    case "lead":
      return (key) => launchLeadJob(relaunch.personId, key)
    case "page":
      return (key) => launchPageJob({ job: relaunch.job }, key)
    case "mission":
      return (key) =>
        launchMissionJob({ job: relaunch.job, opportunityId: relaunch.opportunityId }, key)
    default:
      return assertNever(relaunch)
  }
}

const targetLabelOf = (run: ActiveJobRun): string | null => run.targetLabel

function rowTextsOf(run: ActiveRun): { label: string; detail: string | null } {
  if (run.kind === "job") return { label: JOB_LABELS[run.job], detail: run.targetLabel }
  if (run.type === "AUDIT") {
    const { kind, projectName } = run.audit
    return { label: AUDIT_RUN_LABEL, detail: auditNameOf(kind, projectName) }
  }
  if (run.type === "SPEC_SESSION") {
    const { type, title, projectName } = run.session
    return { label: SPEC_SESSION_TYPE_LABELS[type], detail: joinParts(title, projectName) }
  }
  return {
    label: DEV_RUN_TYPE_LABELS[run.type],
    detail: joinParts(devCardRef(run.card.number), run.card.projectName),
  }
}

const devThreadOf = (run: ActiveCardRun | ActiveAuditRun): OpenDevRun =>
  run.type === "AUDIT" ? auditThreadOf(run) : devCardThreadOf(run)

function RunRow({
  run,
  onOpen,
  onRelaunch,
}: {
  run: ActiveRun
  onOpen: (run: ActiveRun) => void
  onRelaunch?: (run: ActiveRun) => void
}) {
  const { label, detail } = rowTextsOf(run)

  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => {
          onOpen(run)
        }}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-2 text-left hover:bg-muted"
      >
        <RunGlyph run={{ label, status: run.status }} size="md" decorative />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">{label}</span>
          {detail ? (
            <TruncateTooltip className="text-xs text-muted-foreground">{detail}</TruncateTooltip>
          ) : null}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {RUN_STATUS_LABELS[run.status]}
        </span>
      </button>
      {onRelaunch ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            onRelaunch(run)
          }}
        >
          <RotateCcw aria-hidden data-icon="inline-start" />
          Relancer
        </Button>
      ) : null}
    </li>
  )
}

export function ActiveRunsPanel({
  runs,
  launchKeys,
  onClose,
}: {
  runs: readonly ActiveRun[]
  launchKeys: IdempotencyKeys
  onClose: () => void
}) {
  const router = useRouter()
  const openJobThread = useOpenJobThread(targetLabelOf)
  const { open: openDevRunThread } = useDevRunThread()
  const launchJob = useLaunchJob(launchKeys)
  const retryDevRun = useRetryDevCardRun()
  const relaunchAudit = useRelaunchAudit(launchKeys)
  const retrySession = useRetrySpecSession()
  const { active, failed } = panelRuns(runs)

  // Une session a sa page, les autres runs leur fil dans la fenêtre
  const openRun = (run: ActiveRun) => {
    onClose()
    if (run.kind === "job") openJobThread(run, run)
    else if (run.type === "SPEC_SESSION") router.push(devSpecSessionPath(run.session.id))
    else openDevRunThread(devThreadOf(run))
  }

  const relaunchDevRun = (run: ActiveDevRun) => {
    if (run.type === "AUDIT") return relaunchAudit(run)
    if (run.type === "SPEC_SESSION") return retrySession(run.session)
    return retryDevRun(run.card)
  }

  const relaunch = (run: ActiveRun) => {
    if (run.kind === "dev") {
      onClose()
      void relaunchDevRun(run)
      return
    }
    const target = relaunchOf(run)
    if (target === null) return
    onClose()
    void launchJob({
      job: run.job,
      scope: `relaunch:${run.runId}`,
      target: run.targetLabel,
      run: launcherOf(target),
    })
  }

  if (active.length === 0 && failed.length === 0) {
    return <EmptyNote>Aucun run en cours.</EmptyNote>
  }

  return (
    <div className="flex flex-col gap-2">
      <RunSection title="En cours" runs={active} onOpen={openRun} />
      <RunSection title="Échecs" runs={failed} onOpen={openRun} onRelaunch={relaunch} />
    </div>
  )
}

function RunSection({
  title,
  runs,
  onOpen,
  onRelaunch,
}: {
  title: string
  runs: readonly ActiveRun[]
  onOpen: (run: ActiveRun) => void
  onRelaunch?: (run: ActiveRun) => void
}) {
  if (runs.length === 0) return null
  return (
    <section className="flex flex-col gap-0.5">
      <h3 className="px-2 pt-1 text-xs font-medium text-muted-foreground">
        {title} · {runs.length}
      </h3>
      <ul className="flex flex-col">
        {runs.map((run) => (
          <RunRow key={run.runId} run={run} onOpen={onOpen} onRelaunch={onRelaunch} />
        ))}
      </ul>
    </section>
  )
}
