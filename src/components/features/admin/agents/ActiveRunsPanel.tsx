"use client"

import { RotateCcw } from "lucide-react"

import { RunGlyph } from "@/components/features/admin/agents/RunGlyph"
import { useOpenJobThread } from "@/components/features/admin/agents/use-job-row-actions"
import { useLaunchJob } from "@/components/features/admin/agents/use-launch-job"
import { EmptyNote } from "@/components/features/admin/display/EmptyNote"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { Button } from "@/components/ui/button"
import {
  panelRuns,
  relaunchOf,
  type ActiveJobRun,
  type Relaunch,
} from "@/lib/agent-jobs/active-runs"
import type { IdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { JOB_LABELS, jobGlyphRunOf } from "@/lib/agent-jobs/jobs"
import { assertNever } from "@/lib/assert-never"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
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

function RunRow({
  run,
  onOpen,
  onRelaunch,
}: {
  run: ActiveJobRun
  onOpen: (run: ActiveJobRun) => void
  onRelaunch?: (run: ActiveJobRun) => void
}) {
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => {
          onOpen(run)
        }}
        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-2 text-left hover:bg-muted"
      >
        <RunGlyph run={jobGlyphRunOf(run)} size="md" decorative />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">{JOB_LABELS[run.job]}</span>
          {run.targetLabel ? (
            <TruncateTooltip className="text-xs text-muted-foreground">
              {run.targetLabel}
            </TruncateTooltip>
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
  runs: readonly ActiveJobRun[]
  launchKeys: IdempotencyKeys
  onClose: () => void
}) {
  const openJobThread = useOpenJobThread(targetLabelOf)
  const launchJob = useLaunchJob(launchKeys)
  const { active, failed } = panelRuns(runs)

  const openThread = (run: ActiveJobRun) => {
    onClose()
    openJobThread(run, run)
  }

  const relaunch = (run: ActiveJobRun) => {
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
      <RunSection title="En cours" runs={active} onOpen={openThread} />
      <RunSection title="Échecs" runs={failed} onOpen={openThread} onRelaunch={relaunch} />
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
  runs: readonly ActiveJobRun[]
  onOpen: (run: ActiveJobRun) => void
  onRelaunch?: (run: ActiveJobRun) => void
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
