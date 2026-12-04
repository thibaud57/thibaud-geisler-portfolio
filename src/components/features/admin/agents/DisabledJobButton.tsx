import type { ReactNode } from "react"

import { CompactLabel } from "@/components/layout/admin/AdminPageShell"
import { Button } from "@/components/ui/button"
import type { CrmJob } from "@/generated/prisma/client"

import { JOB_ICONS } from "./job-icons"

interface Props {
  job: CrmJob
  label: string
  icon?: ReactNode
  size?: "sm"
}

/** Repli le temps de lire le dernier run : même libellé et même icône, désactivé. */
export function DisabledJobButton({ job, label, icon, size }: Props) {
  const JobIcon = JOB_ICONS[job]

  return (
    <Button type="button" variant="outline" size={size} disabled>
      {icon ?? <JobIcon aria-hidden data-icon="inline-start" />}
      <CompactLabel>{label}</CompactLabel>
    </Button>
  )
}
