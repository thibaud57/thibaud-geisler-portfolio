import { OctagonX } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { RunStatus } from "@/generated/agent-os"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"

import { RunStatusBadge } from "./RunStatusBadge"

/** Actions de l'en-tête du fil d'un run : son état et, tant qu'il est actif, le bouton qui l'arrête. */
export function RunThreadHeader({
  status,
  onStop,
}: {
  status: RunStatus | null
  onStop: () => void
}) {
  return (
    <span className="inline-flex items-center gap-2">
      {status === null ? null : <RunStatusBadge status={status} />}
      {status !== null && isActiveRunStatus(status) ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon-sm" variant="ghost" aria-label="Arrêter le run" onClick={onStop}>
              <OctagonX />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Arrêter le run</TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  )
}
