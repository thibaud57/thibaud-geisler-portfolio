"use client"

import { useState } from "react"
import { Activity } from "lucide-react"

import { ActiveRunsPanel } from "@/components/features/admin/agents/ActiveRunsPanel"
import { useActiveRuns } from "@/components/features/admin/agents/ActiveRunsProvider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { activeRunCount } from "@/lib/agent-jobs/active-runs"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { COUNTER_BADGE_CLASS } from "@/lib/typography"
import { cn } from "@/lib/utils"

export function ActiveRunsButton() {
  const { runs } = useActiveRuns()
  const [open, setOpen] = useState(false)
  // Hors du panneau, démonté à chaque fermeture : un nouvel essai de « Relancer » rejoue la même clé.
  const [launchKeys] = useState(createIdempotencyKeys)
  const count = activeRunCount(runs)
  const waiting = runs.some((run) => run.status === "waiting")

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-lg"
          className="relative"
          aria-label={
            count === 0
              ? "Runs en cours"
              : `Runs en cours : ${count}${waiting ? ", dont un en attente de réponse" : ""}`
          }
        >
          <Activity className="size-5" />
          {count > 0 ? (
            <Badge
              className={cn(
                COUNTER_BADGE_CLASS,
                "absolute -top-0.5 -right-0.5",
                waiting && "bg-info text-info-foreground",
              )}
            >
              {count}
            </Badge>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[min(520px,calc(100svh-(--spacing(20))))] w-90 max-w-[calc(100vw-2rem)] overflow-y-auto p-1.5"
      >
        <ActiveRunsPanel
          runs={runs}
          launchKeys={launchKeys}
          onClose={() => {
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}
