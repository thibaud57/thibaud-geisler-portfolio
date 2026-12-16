"use client"

import { CalendarDays, ChevronDown, CircleAlert } from "lucide-react"

import { FocusableTooltip } from "@/components/features/admin/display/FocusableTooltip"
import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { CrmJob } from "@/generated/prisma/client"
import type { LastRun } from "@/lib/agent-jobs/jobs"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import { ActiveJobButton, activeRunForJob } from "./JobButton"
import { JOB_ICONS } from "./job-icons"
import { useJobButtonLaunch } from "./use-launch-job"

export interface JobChoice {
  /** Portée de la clé d'idempotence : un choix rejoue sa propre demande, jamais celle d'un autre. */
  key: string
  label: string
  meta: string
  tone: "current" | "missing"
  launch: (idempotencyKey: string) => Promise<JobActionResult<{ runId: string }>>
}

interface Props {
  job: CrmJob
  label: string
  size?: "sm"
  lastRun: LastRun | null
  target: string | null
  choices: readonly JobChoice[]
  /** Infobulle du bouton désactivé quand il n'y a rien à choisir. */
  emptyLabel: string
}

/** Un job qui demande un choix : au repos le bouton ouvre ses choix, pendant son run il se comporte comme `JobButton`. */
export function JobMenuButton({ job, label, size, lastRun, target, choices, emptyLabel }: Props) {
  const { launching, launch } = useJobButtonLaunch(job, target)

  const activeRun = activeRunForJob(job, lastRun)
  if (activeRun !== null) {
    return <ActiveJobButton job={job} label={label} size={size} run={activeRun} target={target} />
  }

  const JobIcon = JOB_ICONS[job]

  if (choices.length === 0) {
    return (
      <FocusableTooltip label={emptyLabel} className="rounded-md">
        <Button type="button" variant="outline" size={size} disabled>
          <JobIcon aria-hidden data-icon="inline-start" />
          <CompactLabel>{label}</CompactLabel>
        </Button>
      </FocusableTooltip>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size={size} disabled={launching}>
          <JobIcon aria-hidden data-icon="inline-start" />
          <CompactLabel className="inline-flex items-center gap-1">
            {label}
            <ChevronDown aria-hidden />
          </CompactLabel>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        {choices.map((choice) => (
          <DropdownMenuItem
            key={choice.key}
            onSelect={() => void launch(choice.key, choice.launch)}
          >
            {choice.tone === "current" ? (
              <CalendarDays />
            ) : (
              <CircleAlert className="text-warning" />
            )}
            {choice.label}
            <span className="ml-auto pl-3 text-xs text-muted-foreground tabular-nums">
              {choice.meta}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
