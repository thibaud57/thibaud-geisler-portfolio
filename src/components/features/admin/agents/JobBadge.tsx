"use client"

import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import { JOB_LABELS, type LastRun } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"

interface Props {
  run: LastRun
  onOpen: () => void
}

/** Run d'un job en liste ou en vue détail : le badge d'état, dans un bouton nu, ouvre le fil du job. */
export function JobBadge({ run, onOpen }: Props) {
  return (
    <button
      type="button"
      aria-label={`Ouvrir le fil du job ${JOB_LABELS[run.job]} : ${RUN_STATUS_LABELS[run.status]}`}
      // Une ligne de liste ouvre sa vue détail au clic : le badge ne doit pas la déclencher.
      onClick={(event) => {
        event.stopPropagation()
        onOpen()
      }}
      className="inline-flex rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring hover:*:data-[slot=badge]:bg-accent"
    >
      <RunStatusBadge status={run.status} />
    </button>
  )
}
