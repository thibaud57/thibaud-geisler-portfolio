"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"

import type { CrmJob } from "@/generated/prisma/client"

import { JobThread } from "./JobThread"

export interface OpenJobThread {
  readonly runId: string
  readonly from: string
  readonly target: string | null
  readonly job: CrmJob
}

interface JobThreadContextValue {
  open: (input: OpenJobThread) => void
  close: () => void
}

const JobThreadContext = createContext<JobThreadContextValue | null>(null)

export function useJobThread(): JobThreadContextValue {
  const context = useContext(JobThreadContext)
  if (!context) throw new Error("useJobThread must be used within a JobThreadProvider.")
  return context
}

export function JobThreadProvider({ children }: { children: ReactNode }) {
  // Un nouvel open remplace le fil ouvert : la clé le remonte sur son run
  const [thread, setThread] = useState<OpenJobThread | null>(null)

  const value = useMemo<JobThreadContextValue>(
    () => ({
      open: setThread,
      close: () => {
        setThread(null)
      },
    }),
    [],
  )

  return (
    <JobThreadContext value={value}>
      {children}
      {thread === null ? null : <JobThread key={thread.runId} {...thread} onClose={value.close} />}
    </JobThreadContext>
  )
}
