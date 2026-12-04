import { CircleCheck, CirclePause, CircleX, Clock, LoaderCircle, OctagonX } from "lucide-react"

import type { RunStatus } from "@/generated/agent-os"
import type { IconComponent } from "@/lib/icons"

export const RUN_STATUS_ICONS: Record<RunStatus, IconComponent> = {
  queued: Clock,
  running: LoaderCircle,
  waiting: CirclePause,
  done: CircleCheck,
  failed: CircleX,
  interrupted: OctagonX,
}

// Le token colore le glyphe seul (docs/DESIGN.md § Icônes).
export const RUN_STATUS_TONES: Record<RunStatus, string> = {
  queued: "text-muted-foreground",
  running: "text-warning",
  waiting: "text-info",
  done: "text-success",
  failed: "text-destructive",
  interrupted: "text-muted-foreground",
}
