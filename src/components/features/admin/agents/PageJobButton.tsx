"use client"

import type { ReactNode } from "react"

import { defaultClosingFriday } from "@/lib/crm/weekly-reviews"
import type { LastRun } from "@/lib/agent-jobs/jobs"
import { toIsoDate } from "@/lib/date-time"
import { launchPageJob } from "@/server/actions/agent-jobs"
import type { PageJobInput } from "@/server/actions/agent-jobs.types"

import { JobButton } from "./JobButton"

interface Props {
  job: PageJobInput["job"]
  label: string
  icon?: ReactNode
  lastRun: LastRun | null
}

// Le vendredi se calcule au clic, dans le navigateur : c'est son fuseau et son jour qui comptent.
const inputFor = (job: PageJobInput["job"]): PageJobInput =>
  job === "WEEKLY_REVIEW" ? { job, friday: toIsoDate(defaultClosingFriday(new Date())) } : { job }

/** Bouton d'un job lancé depuis une page, sans cible (sourcing, revue du jour, revue de la semaine). */
export function PageJobButton({ job, label, icon, lastRun }: Props) {
  return (
    <JobButton
      job={job}
      label={label}
      icon={icon}
      lastRun={lastRun}
      launch={(idempotencyKey) => launchPageJob(inputFor(job), idempotencyKey)}
      target={null}
    />
  )
}
