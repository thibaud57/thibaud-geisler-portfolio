import { CircleCheck, CirclePause, CircleX, Clock, LoaderCircle, OctagonX } from "lucide-react"

import type { RunStatus } from "@/generated/agent-os"
import type { IconComponent } from "@/lib/icons"
import type { Tone } from "@/lib/tone"

export const RUN_STATUS_ICONS: Record<RunStatus, IconComponent> = {
  queued: Clock,
  running: LoaderCircle,
  waiting: CirclePause,
  done: CircleCheck,
  failed: CircleX,
  interrupted: OctagonX,
}

// Le token colore le glyphe seul (docs/DESIGN.md § Composants, Badges).
export const RUN_STATUS_TONES: Record<RunStatus, Tone> = {
  queued: "muted",
  running: "info",
  waiting: "warning",
  done: "success",
  failed: "destructive",
  interrupted: "muted",
}
