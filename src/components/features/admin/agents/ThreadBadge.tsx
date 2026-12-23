"use client"

import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import type { RunStatus } from "@/generated/agent-os"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"

interface Props {
  // Complète « Ouvrir le fil … » : « du run », « du job Enrichissement ».
  thread: string
  status: RunStatus
  onOpen: () => void
}

/** Badge d'état qui ouvre le fil de son run. */
export function ThreadBadge({ thread, status, onOpen }: Props) {
  return (
    <button
      type="button"
      aria-label={`Ouvrir le fil ${thread} : ${RUN_STATUS_LABELS[status]}`}
      // Une ligne de liste ouvre sa vue détail au clic : le badge ne doit pas la déclencher.
      onClick={(event) => {
        event.stopPropagation()
        onOpen()
      }}
      className="inline-flex rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring hover:*:data-[slot=badge]:bg-accent"
    >
      <RunStatusBadge status={status} />
    </button>
  )
}
