"use client"

import { useEffect, useState } from "react"

import { msToNextStep, type RunTimes } from "@/lib/agent-jobs/run-progress"

/** Heure du navigateur, relue quand la durée affichée d'un run qui avance change. */
export function useRunClock({ startedAt, endedAt }: RunTimes): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (startedAt === null || endedAt !== null) return
    const start = Date.parse(startedAt)

    let timer: number
    const tick = () => {
      const current = Date.now()
      setNow(current)
      timer = window.setTimeout(tick, msToNextStep(Math.max(0, current - start)))
    }
    timer = window.setTimeout(tick, 0)

    return () => {
      window.clearTimeout(timer)
    }
  }, [startedAt, endedAt])

  return now
}
