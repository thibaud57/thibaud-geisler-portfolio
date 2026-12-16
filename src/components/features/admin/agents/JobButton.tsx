"use client"

import type { ReactNode } from "react"

import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import type { CrmJob } from "@/generated/prisma/client"
import { JOB_DEFAULT_ORIGINS, type LastRun } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import { JOB_ICONS } from "./job-icons"
import { useJobThread } from "./AgentPanelProvider"
import { RUN_STATUS_ICONS, RUN_STATUS_TONES } from "./run-status-display"
import { useJobButtonLaunch } from "./use-launch-job"

// Un bouton ne lance qu'une demande à la fois : une clé fixe suffit.
const LAUNCH_SCOPE = "launch"

interface Props {
  job: CrmJob
  label: string
  // Surcharge de l'icône du job. Rendue par l'appelant : un composant d'icône ne traverse pas la frontière serveur/client.
  icon?: ReactNode
  size?: "sm"
  lastRun: LastRun | null
  launch: (idempotencyKey: string) => Promise<JobActionResult<{ runId: string }>>
  target: string | null
}

export const activeRunForJob = (job: CrmJob, lastRun: LastRun | null): LastRun | null =>
  lastRun !== null && lastRun.job === job && isActiveRunStatus(lastRun.status) ? lastRun : null

interface ActiveProps {
  job: CrmJob
  label: string
  size?: "sm"
  /** Un run actif du job : `isActiveRunStatus(run.status)`. */
  run: LastRun
  target: string | null
}

/** Run actif : le glyphe coloré de l'état remplace l'icône du job, le clic ouvre le fil. */
export function ActiveJobButton({ job, label, size, run, target }: ActiveProps) {
  const { open } = useJobThread()
  const StatusIcon = RUN_STATUS_ICONS[run.status]
  const statusLabel = RUN_STATUS_LABELS[run.status]

  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      aria-label={`${label} : ${statusLabel}, ouvrir le fil`}
      onClick={() => {
        open({ runId: run.runId, from: JOB_DEFAULT_ORIGINS[job], target, job })
      }}
    >
      <StatusIcon className={RUN_STATUS_TONES[run.status]} />
      <CompactLabel>{label}</CompactLabel>
      <CompactLabel className="font-normal text-muted-foreground">· {statusLabel}</CompactLabel>
    </Button>
  )
}

/** Au repos il lance le job, pendant son run il montre l'état et ouvre le fil (docs/DESIGN.md § Mapping Composants). */
export function JobButton({ job, label, icon, size, lastRun, launch, target }: Props) {
  const { launching, launch: launchFromButton } = useJobButtonLaunch(job, target)

  const activeRun = activeRunForJob(job, lastRun)

  if (activeRun !== null) {
    return <ActiveJobButton job={job} label={label} size={size} run={activeRun} target={target} />
  }

  const JobIcon = JOB_ICONS[job]

  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      disabled={launching}
      onClick={() => void launchFromButton(LAUNCH_SCOPE, launch)}
    >
      {icon ?? <JobIcon aria-hidden data-icon="inline-start" />}
      <CompactLabel>{label}</CompactLabel>
    </Button>
  )
}
