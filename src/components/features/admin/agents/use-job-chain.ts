"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { RunStatus } from "@/generated/agent-os"
import { reduceThread, type Thread, type ThreadStatusTexts } from "@/lib/agent-jobs/thread"
import { dateOrNull } from "@/lib/date-time"
import { runTimesOf, type RunTimes } from "@/lib/dev/run-progress"
import { readJobRunChain } from "@/server/actions/agent-jobs"

import { useActiveRuns } from "./ActiveRunsProvider"
import { useRunEvents } from "./use-run-events"

type Chain =
  | { phase: "loading" }
  | { phase: "unreadable"; message: string }
  | {
      phase: "ready"
      runIds: readonly string[]
      status: RunStatus
      quotaResetsAt: Date | null
    }

const NO_RUN_IDS: readonly string[] = []

export interface RunChain {
  /** Message de la chaîne illisible, `null` sinon. */
  unreadable: string | null
  thread: Thread
  /** Heures du dernier run, en regard de l'avancement. */
  times: RunTimes
  streamFailed: boolean
  /** Statut du run : celui du fil dès son premier événement, celui lu avec la chaîne avant. */
  status: RunStatus | null
  latestRunId: string
  /** Une suite vient d'être demandée : son run n'a pas encore émis d'événement. */
  awaitingNewRun: boolean
  /** Le rejeu du dernier run a rejoint l'état lu avec la chaîne. */
  replayed: boolean
  /** Relit la chaîne : le run a avancé pendant que l'admin lisait le fil. */
  reload: () => void
  /** Le fil suit le run d'une suite qui vient d'être demandée. */
  follow: (runId: string) => void
  /** Le même run est reparti par un message : son flux clos se rouvre, la chaîne se relit. */
  reopen: (runId: string) => void
}

/**
 * Chaîne des runs qui mène à un run (lue, puis rouverte à chaque conflit) et son fil rejoué puis suivi en direct.
 * `statusTexts`, propres à la surface, doit garder son identité d'un rendu à l'autre.
 */
export function useRunChain(runId: string, statusTexts?: ThreadStatusTexts): RunChain {
  const [chain, setChain] = useState<Chain>({ phase: "loading" })
  // Un conflit relit la chaîne : le nouveau tableau de runs rouvre le flux du run en cours
  const [reloads, setReloads] = useState(0)
  // La chaîne se relit depuis son dernier run connu : `readJobRunChain` remonte les parents seulement,
  // relire depuis `runId` perdrait les suites ajoutées par `follow`.
  const latestRunIdRef = useRef(runId)

  useEffect(() => {
    let ignore = false
    void readJobRunChain(latestRunIdRef.current).then((result) => {
      if (ignore) return
      setChain(
        result.ok
          ? {
              phase: "ready",
              runIds: result.value.runIds,
              status: result.value.status,
              quotaResetsAt: dateOrNull(result.value.quotaResetsAt),
            }
          : { phase: "unreadable", message: result.message },
      )
    })
    return () => {
      ignore = true
    }
  }, [reloads])

  const runIds = chain.phase === "ready" ? chain.runIds : NO_RUN_IDS
  const quotaResetsAt = chain.phase === "ready" ? chain.quotaResetsAt : null
  const { entries, failed, forget } = useRunEvents(runIds)
  const thread = useMemo(
    () => reduceThread(entries, { quotaResetsAt, statusTexts }),
    [entries, quotaResetsAt, statusTexts],
  )

  const latestRunId = runIds.at(-1) ?? runId
  const lastEntryRunId = entries.at(-1)?.runId

  // Une chaîne devenue illisible garde son dernier run connu : la relecture suivante repart de lui
  const knownLatestRunId = runIds.at(-1)
  useEffect(() => {
    if (knownLatestRunId !== undefined) latestRunIdRef.current = knownLatestRunId
  }, [knownLatestRunId])

  // Un quota atteint en cours de run n'a son heure de reprise que dans l'état lu après l'échec :
  // seul `quotaResetsAt` change, `runIds` garde son identité pour que le flux ne se rouvre pas
  const failedRun = thread.status === "failed"
  useEffect(() => {
    if (!failedRun) return
    let ignore = false
    void readJobRunChain(latestRunId).then((result) => {
      const resetsAt = result.ok ? dateOrNull(result.value.quotaResetsAt) : null
      if (ignore || resetsAt === null) return
      setChain((current) =>
        current.phase === "ready" ? { ...current, quotaResetsAt: resetsAt } : current,
      )
    })
    return () => {
      ignore = true
    }
  }, [failedRun, latestRunId])

  const reload = useCallback(() => {
    setReloads((count) => count + 1)
  }, [])

  const follow = useCallback((followUpId: string) => {
    setChain((current) =>
      current.phase === "ready" ? { ...current, runIds: [...current.runIds, followUpId] } : current,
    )
  }, [])

  const reopen = useCallback(
    (restartedId: string) => {
      // La chaîne relue rouvre le flux : l'ouvrir ici aussi le rejouerait deux fois
      forget(restartedId)
      reload()
    },
    [forget, reload],
  )

  return {
    unreadable: chain.phase === "unreadable" ? chain.message : null,
    thread,
    times: runTimesOf(entries),
    streamFailed: failed,
    // Avant le premier événement du flux, l'état lu avec la chaîne tient lieu de badge
    status: thread.status ?? (chain.phase === "ready" ? chain.status : null),
    latestRunId,
    awaitingNewRun: entries.length > 0 && lastEntryRunId !== latestRunId,
    replayed:
      chain.phase === "ready" && thread.status === chain.status && lastEntryRunId === latestRunId,
    reload,
    follow,
    reopen,
  }
}

export const useJobChain = (runId: string) => useRunChain(runId)

/**
 * La liste et la fiche suivent le run : une actualisation par nouvel état, une fois le rejeu arrivé à l'état
 * lu avec la chaîne (il repasse sinon par chaque ancien état du run, que la liste reflète déjà).
 */
export function useRefreshOnRunStatus(status: RunStatus | null, replayed: boolean): void {
  const { refresh } = useActiveRuns()
  const refreshedStatus = useRef<RunStatus | null>(null)

  useEffect(() => {
    if (status === null) return
    if (refreshedStatus.current === null) {
      if (replayed) refreshedStatus.current = status
      return
    }
    if (status === refreshedStatus.current) return
    refreshedStatus.current = status
    refresh({ force: true })
  }, [status, replayed, refresh])
}
