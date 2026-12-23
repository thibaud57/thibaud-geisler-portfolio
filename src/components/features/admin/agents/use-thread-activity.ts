"use client"

import { useEffect, useRef, useState } from "react"

import type { RunStatus } from "@/generated/agent-os"
import type { Thread } from "@/lib/agent-jobs/thread"
import {
  threadActivityOf,
  WORKING_SILENCE_MS,
  type ThreadActivity,
} from "@/lib/agent-jobs/thread-activity"

interface Heard {
  readonly text: string | null
  readonly status: RunStatus | null
  readonly textAt: number | null
}

const lastTextOf = (items: Thread["items"]): string | null => {
  const item = items.findLast((candidate) => candidate.kind === "text")
  return item?.kind === "text" ? item.markdown : null
}

// Un changement d'état oublie le texte d'avant : le run qui repart est silencieux jusqu'au suivant
const heardOf = (previous: Heard, { items, status }: Thread, now: number): Heard => {
  const text = lastTextOf(items)
  if (status !== previous.status) return { text, status, textAt: null }
  return { text, status, textAt: text === previous.text ? previous.textAt : now }
}

/**
 * Ce que fait le run à l'horloge du navigateur : réévalué quand un message cesse d'arriver. Flux perdu, on ne sait plus
 * s'il travaille : rien n'est dit.
 */
export function useThreadActivity(thread: Thread, streamFailed: boolean): ThreadActivity {
  const [activity, setActivity] = useState<ThreadActivity>(null)
  const heard = useRef<Heard>({ text: null, status: null, textAt: null })

  useEffect(() => {
    heard.current = heardOf(heard.current, thread, Date.now())
    const { textAt } = heard.current

    let timer: number
    const evaluate = () => {
      const now = Date.now()
      const next = threadActivityOf(thread, textAt, now)
      setActivity(next)
      if (next === "writing" && textAt !== null) {
        timer = window.setTimeout(evaluate, textAt + WORKING_SILENCE_MS - now)
      }
    }
    timer = window.setTimeout(evaluate, 0)

    return () => {
      window.clearTimeout(timer)
    }
  }, [thread])

  // L'évaluation suit d'un tour de boucle : un run qui n'est plus en cours ne garde rien d'avant
  return thread.status === "running" && !streamFailed ? activity : null
}
