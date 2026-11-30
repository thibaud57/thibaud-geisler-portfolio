"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import type { RunStatus } from "@/generated/agent-os"
import { reduceThread, type Thread } from "@/lib/agent-jobs/thread"
import { readJobRunChain } from "@/server/actions/agent-jobs"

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

const resetsAtOf = (iso: string | null): Date | null => (iso === null ? null : new Date(iso))

interface JobChain {
  /** Message de la chaîne illisible, `null` sinon. */
  unreadable: string | null
  thread: Thread
  /** Le flux ne répond plus. */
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
}

/** Chaîne des runs d'un job (lue, puis rouverte à chaque conflit) et son fil rejoué puis suivi en direct. */
export function useJobChain(runId: string): JobChain {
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
              quotaResetsAt: resetsAtOf(result.value.quotaResetsAt),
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
  const { entries, failed } = useRunEvents(runIds)
  const thread = useMemo(() => reduceThread(entries, { quotaResetsAt }), [entries, quotaResetsAt])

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
      const resetsAt = result.ok ? resetsAtOf(result.value.quotaResetsAt) : null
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

  return {
    unreadable: chain.phase === "unreadable" ? chain.message : null,
    thread,
    streamFailed: failed,
    // Avant le premier événement du flux, l'état lu avec la chaîne tient lieu de badge
    status: thread.status ?? (chain.phase === "ready" ? chain.status : null),
    latestRunId,
    awaitingNewRun: entries.length > 0 && lastEntryRunId !== latestRunId,
    replayed:
      chain.phase === "ready" && thread.status === chain.status && lastEntryRunId === latestRunId,
    reload,
    follow,
  }
}
