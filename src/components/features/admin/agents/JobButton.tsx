"use client"

import { useState, type ReactNode } from "react"

import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import type { CrmJob } from "@/generated/prisma/client"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { JOB_DEFAULT_ORIGINS, type LastRun } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import { JOB_ICONS } from "./job-icons"
import { useJobThread } from "./AgentPanelProvider"
import { RUN_STATUS_ICONS, RUN_STATUS_TONES } from "./run-status-display"
import { useLaunchJob } from "./use-launch-job"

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

/** Au repos il lance le job, pendant son run il montre l'état et ouvre le fil (docs/DESIGN.md § Mapping Composants). */
export function JobButton({ job, label, icon, size, lastRun, launch, target }: Props) {
  const { open } = useJobThread()
  // Une clé par demande, gardée jusqu'à son succès : un délai dépassé rejoue le même run au prochain clic.
  const [launchKeys] = useState(createIdempotencyKeys)
  const launchAndFollow = useLaunchJob(launchKeys)
  const [launching, setLaunching] = useState(false)

  const activeRun =
    lastRun !== null && lastRun.job === job && isActiveRunStatus(lastRun.status) ? lastRun : null

  const handleLaunch = async () => {
    setLaunching(true)
    try {
      await launchAndFollow({ job, scope: LAUNCH_SCOPE, target, run: launch })
    } finally {
      setLaunching(false)
    }
  }

  if (activeRun === null) {
    const JobIcon = JOB_ICONS[job]

    return (
      <Button
        type="button"
        variant="outline"
        size={size}
        disabled={launching}
        onClick={() => void handleLaunch()}
      >
        {icon ?? <JobIcon aria-hidden data-icon="inline-start" />}
        <CompactLabel>{label}</CompactLabel>
      </Button>
    )
  }

  const StatusIcon = RUN_STATUS_ICONS[activeRun.status]
  const statusLabel = RUN_STATUS_LABELS[activeRun.status]

  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      aria-label={`${label} : ${statusLabel}, ouvrir le fil`}
      onClick={() => {
        open({ runId: activeRun.runId, from: JOB_DEFAULT_ORIGINS[job], target, job })
      }}
    >
      <StatusIcon className={RUN_STATUS_TONES[activeRun.status]} />
      <CompactLabel>{label}</CompactLabel>
      <CompactLabel className="font-normal text-muted-foreground">· {statusLabel}</CompactLabel>
    </Button>
  )
}
