"use client"

import { RunConfirmDialog } from "@/components/features/admin/agents/RunConfirmDialog"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

/** `dismissed` : annulé, ou modale fermée sans confirmation. */
export type AbandonCloseReason = "abandoned" | "dismissed"

interface Props<Target> {
  /** `null` : la modale est fermée. */
  target: Target | null
  description: string
  // Le toast de succès est à sa charge : sa description dépend de ce qui est abandonné.
  abandon: (target: Target) => Promise<JobActionResult<unknown>>
  onClose: (reason: AbandonCloseReason) => void
}

export function AbandonRunDialog<Target extends { name: string }>({
  target,
  description,
  abandon,
  onClose,
}: Props<Target>) {
  return (
    <RunConfirmDialog
      target={target}
      title={(shown) => <>Abandonner le run de « {shown.name} » ?</>}
      description={description}
      actionLabel="Abandonner"
      act={abandon}
      onDone={() => {
        onClose("abandoned")
      }}
      onDismiss={() => {
        onClose("dismissed")
      }}
    />
  )
}
