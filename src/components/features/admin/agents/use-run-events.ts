"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import * as z from "zod"

import type { ThreadEntry } from "@/lib/agent-jobs/thread"
import { runEventSchema } from "@/lib/agent-os/run-events"

// Trois coupures de suite sans reconnexion ni événement : le relais ne répond plus (session expirée, agent-os arrêté)
const MAX_SILENT_ERRORS = 3

const EVENT_TYPES = runEventSchema.options.map((option) => option.shape.type.value)

// Le relais nomme chaque trame (`event: <type>`) : le corps JSON est le seul contenu à parser.
const messageSchema = z
  .string()
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown
    } catch {
      ctx.issues.push({ code: "custom", message: "JSON invalide", input: text })
      return z.NEVER
    }
  })
  .pipe(runEventSchema)

const without = (entries: readonly ThreadEntry[], runId: string): readonly ThreadEntry[] =>
  entries.some((entry) => entry.runId === runId)
    ? entries.filter((entry) => entry.runId !== runId)
    : entries

// Les blocs d'un même message font une seule entrée : un run de plusieurs heures en envoie des milliers,
// que le réducteur du fil relirait à chacun.
const appended = (
  entries: readonly ThreadEntry[],
  { runId, event }: ThreadEntry,
): readonly ThreadEntry[] => {
  const last = entries.at(-1)
  if (
    event.type !== "text" ||
    event.startsMessage ||
    last?.runId !== runId ||
    last.event.type !== "text"
  ) {
    return [...entries, { runId, event }]
  }
  const merged = { ...last.event, text: `${last.event.text}${event.text}` }
  return [...entries.slice(0, -1), { runId, event: merged }]
}

/**
 * Un `EventSource` par run, du plus ancien au plus récent : le suivant s'ouvre quand le précédent
 * envoie `end`. La reprise après une coupure est celle d'`EventSource` (`Last-Event-ID`).
 * `runIds` doit garder son identité d'un rendu à l'autre : un nouveau tableau rouvre la chaîne,
 * sans rejouer les runs dont l'`end` est déjà reçu. `retry` la rouvre de même, pour les mêmes runs.
 * `forget` oublie un run fini qui est reparti : la prochaine ouverture le rejoue depuis son début.
 */
export function useRunEvents(runIds: readonly string[]): {
  entries: readonly ThreadEntry[]
  failed: boolean
  retry: () => void
  forget: (runId: string) => void
} {
  const [entries, setEntries] = useState<readonly ThreadEntry[]>([])
  const [attempt, setAttempt] = useState(0)
  // Rattaché à la chaîne et à l'essai qui ont échoué : une chaîne rechargée ou rouverte repart sans échec
  const [failure, setFailure] = useState<{
    readonly chain: readonly string[]
    readonly attempt: number
  } | null>(null)
  const endedRuns = useRef(new Set<string>())

  useEffect(() => {
    let source: EventSource | null = null
    let openRunId: string | null = null

    const follow = (index: number): void => {
      const runId = runIds[index]
      if (runId === undefined) return
      if (endedRuns.current.has(runId)) {
        follow(index + 1)
        return
      }

      let silentErrors = 0
      const stream = new EventSource(`/admin/api/runs/${runId}/events`)
      source = stream
      openRunId = runId

      const onEvent = (message: MessageEvent) => {
        silentErrors = 0
        const parsed = messageSchema.safeParse(message.data)
        if (!parsed.success) return

        const { data: event } = parsed
        setEntries((previous) => appended(previous, { runId, event }))
        if (event.type === "end") {
          stream.close()
          endedRuns.current.add(runId)
          openRunId = null
          follow(index + 1)
        }
      }
      for (const type of EVENT_TYPES) stream.addEventListener(type, onEvent)

      // Une reconnexion réussie prouve que le relais répond : un run `waiting` muet pendant des heures
      // se reconnecte régulièrement sans émettre d'événement.
      stream.addEventListener("open", () => {
        silentErrors = 0
      })

      stream.addEventListener("error", () => {
        silentErrors += 1
        // Un statut HTTP refusé (404, 502, redirection vers la connexion) ferme la source sans reprise :
        // aucune autre erreur ne viendrait compléter le compte.
        if (stream.readyState === EventSource.CLOSED || silentErrors >= MAX_SILENT_ERRORS) {
          stream.close()
          setFailure({ chain: runIds, attempt })
        }
      })
    }

    follow(0)

    return () => {
      source?.close()
      // Un run rouvert rejoue tous ses événements : ceux déjà reçus ne se comptent pas deux fois
      const interrupted = openRunId
      if (interrupted !== null) setEntries((previous) => without(previous, interrupted))
    }
  }, [runIds, attempt])

  const retry = useCallback(() => {
    setAttempt((count) => count + 1)
  }, [])

  const forget = useCallback((runId: string) => {
    endedRuns.current.delete(runId)
    setEntries((previous) => without(previous, runId))
  }, [])

  return {
    entries,
    failed: failure?.chain === runIds && failure.attempt === attempt,
    retry,
    forget,
  }
}
