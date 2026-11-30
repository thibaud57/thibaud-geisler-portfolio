"use client"

import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import { ENRICH_COMPANY_JOB, JOB_LABELS } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import type { LastRun } from "@/server/queries/job-runs"

interface Props {
  run: LastRun
  onOpen: () => void
}

/** Run d'un enrichissement en liste ou en vue détail : le badge d'état, dans un bouton nu, ouvre le fil du job. */
export function JobBadge({ run, onOpen }: Props) {
  return (
    <button
      type="button"
      aria-label={`Ouvrir le fil du job ${JOB_LABELS[ENRICH_COMPANY_JOB]} : ${RUN_STATUS_LABELS[run.status]}`}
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
