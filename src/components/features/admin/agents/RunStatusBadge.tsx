import { Badge } from "@/components/ui/badge"
import type { RunStatus } from "@/generated/agent-os"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { TONE_TEXT_CLASS } from "@/lib/tone"

import { RUN_STATUS_ICONS, RUN_STATUS_TONES } from "./run-status-display"

/** Badge `secondary` neutre : seul le glyphe porte la couleur de l'état (docs/DESIGN.md § Composants, Badges). */
export function RunStatusBadge({ status }: { status: RunStatus }) {
  const Icon = RUN_STATUS_ICONS[status]

  return (
    <Badge variant="secondary">
      <Icon data-icon="inline-start" className={TONE_TEXT_CLASS[RUN_STATUS_TONES[status]]} />
      {RUN_STATUS_LABELS[status]}
    </Badge>
  )
}
