"use client"

import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import {
  RUN_STATUS_ICONS,
  RUN_STATUS_TONES,
} from "@/components/features/admin/agents/run-status-display"
import type { RunStatus } from "@/generated/agent-os"
import type { CrmJob } from "@/generated/prisma/client"
import { glyphStatus } from "@/lib/agent-jobs/active-runs"
import { JOB_LABELS } from "@/lib/agent-jobs/jobs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import { cn } from "@/lib/utils"
import { TONE_TEXT_CLASS } from "@/lib/tone"

interface Props {
  run: { job: CrmJob; status: RunStatus } | null
  size?: "sm" | "md"
  // Dans un élément déjà cliquable qui écrit l'état (panneau des runs) : glyphe muet, sans infobulle focusable.
  decorative?: boolean
}

export function RunGlyph({ run, size = "sm", decorative = false }: Props) {
  const status = glyphStatus(run?.status ?? null)
  if (run === null || status === null) return null
  const Icon = RUN_STATUS_ICONS[status]
  const icon = (
    <Icon
      aria-hidden
      className={cn(
        size === "sm" ? "size-3.5" : "size-4",
        TONE_TEXT_CLASS[RUN_STATUS_TONES[status]],
      )}
    />
  )
  if (decorative) return icon
  return (
    <FocusableTooltip
      label={`${JOB_LABELS[run.job]} : ${RUN_STATUS_LABELS[status]}`}
      className="me-1.5 align-[-2px]"
    >
      {icon}
    </FocusableTooltip>
  )
}
