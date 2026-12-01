import type { ReactNode } from "react"

import { Button } from "@/components/ui/button"
import type { CrmJob } from "@/generated/prisma/client"

import { JOB_ICONS } from "./job-icons"

interface Props {
  job: CrmJob
  label: string
  icon?: ReactNode
  size?: "sm"
}

/** Repli d'un bouton de job le temps de lire son dernier run : même libellé et même icône, désactivé. */
export function DisabledJobButton({ job, label, icon, size }: Props) {
  const JobIcon = JOB_ICONS[job]

  return (
    <Button type="button" variant="outline" size={size} disabled>
      {icon ?? <JobIcon aria-hidden data-icon="inline-start" />}
      {label}
    </Button>
  )
}
