import { Suspense, type ComponentProps, type ReactNode } from "react"

import type { CrmJob } from "@/generated/prisma/client"
import type { LastRun } from "@/lib/agent-jobs/jobs"
import type { JobRunTarget } from "@/server/crm/job-runs"
import { findLastRun } from "@/server/queries/job-runs"

import { DisabledJobButton } from "./DisabledJobButton"
import { JobButton } from "./JobButton"
import { JobMenuButton } from "./JobMenuButton"
import { PageJobButton } from "./PageJobButton"

interface SlotProps {
  job: CrmJob
  runTarget: JobRunTarget
  label: string
  icon?: ReactNode
  size?: "sm"
  children: (lastRun: LastRun | null) => ReactNode
}

// Lecture sans cache : sous <Suspense>, la page et ses données n'attendent pas agent-os.
async function WithLastRun({
  job,
  runTarget,
  children,
}: Pick<SlotProps, "job" | "runTarget" | "children">) {
  return children(await findLastRun(job, runTarget))
}

function Slot({ children, ...button }: SlotProps) {
  const { job, runTarget, label, icon, size } = button

  return (
    <Suspense fallback={<DisabledJobButton job={job} label={label} icon={icon} size={size} />}>
      <WithLastRun job={job} runTarget={runTarget}>
        {children}
      </WithLastRun>
    </Suspense>
  )
}

type FicheButtonProps = Omit<ComponentProps<typeof JobButton>, "lastRun"> & {
  runTarget: Exclude<JobRunTarget, { kind: "page" }>
}

export function JobButtonSlot({ runTarget, ...button }: FicheButtonProps) {
  return (
    <Slot
      job={button.job}
      runTarget={runTarget}
      label={button.label}
      icon={button.icon}
      size={button.size}
    >
      {(lastRun) => <JobButton {...button} lastRun={lastRun} />}
    </Slot>
  )
}

type MenuButtonProps = Omit<ComponentProps<typeof JobMenuButton>, "lastRun"> & {
  runTarget: Exclude<JobRunTarget, { kind: "page" }>
}

export function JobMenuButtonSlot({ runTarget, ...button }: MenuButtonProps) {
  return (
    <Slot job={button.job} runTarget={runTarget} label={button.label} size={button.size}>
      {(lastRun) => <JobMenuButton {...button} lastRun={lastRun} />}
    </Slot>
  )
}

type PageButtonProps = Omit<ComponentProps<typeof PageJobButton>, "lastRun">

export function PageJobButtonSlot(button: PageButtonProps) {
  return (
    <Slot job={button.job} runTarget={{ kind: "page" }} label={button.label} icon={button.icon}>
      {(lastRun) => <PageJobButton {...button} lastRun={lastRun} />}
    </Slot>
  )
}
