"use client"

import { ThreadBadge } from "@/components/features/admin/agents/ThreadBadge"
import { JOB_LABELS, type LastRun } from "@/lib/agent-jobs/jobs"

interface Props {
  run: LastRun
  onOpen: () => void
}

export function JobBadge({ run, onOpen }: Props) {
  return (
    <ThreadBadge thread={`du job ${JOB_LABELS[run.job]}`} status={run.status} onOpen={onOpen} />
  )
}
