"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { useRouter } from "next/navigation"

import type { ActiveJobRun } from "@/lib/agent-jobs/active-runs"
import { readActiveJobRuns } from "@/server/actions/agent-jobs"

const POLL_MS = 15_000

interface ActiveRunsContextValue {
  readonly runs: readonly ActiveJobRun[]
  // `force` : l'appelant sait qu'un run a bougé (fil, arrêt), les listes relisent même si agent-os ne répond pas.
  refresh: (options?: { force?: boolean }) => void
}

const ActiveRunsContext = createContext<ActiveRunsContextValue | null>(null)

export function useActiveRuns(): ActiveRunsContextValue {
  const context = useContext(ActiveRunsContext)
  if (!context) throw new Error("useActiveRuns must be used within an ActiveRunsProvider.")
  return context
}

const signatureOf = (runs: readonly ActiveJobRun[]): string =>
  runs
    .map((run) => `${run.runId}:${run.status}`)
    .sort()
    .join("|")

export function ActiveRunsProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const [runs, setRuns] = useState<readonly ActiveJobRun[]>([])
  const signature = useRef<string | null>(null)
  const request = useRef(0)
  // Une lecture plus récente remplace la précédente sans perdre sa demande de rafraîchissement.
  const pendingForce = useRef(false)

  const refresh = useCallback(
    ({ force = false }: { force?: boolean } = {}) => {
      const id = ++request.current
      pendingForce.current ||= force
      const settle = (result: Awaited<ReturnType<typeof readActiveJobRuns>> | null) => {
        if (id !== request.current) return
        const forced = pendingForce.current
        pendingForce.current = false
        // agent-os injoignable ou session perdue : la dernière lecture reste affichée, rien d'inventé.
        if (!result?.ok) {
          if (forced) router.refresh()
          return
        }
        const next = signatureOf(result.value)
        const changed = signature.current !== null && signature.current !== next
        // Un run a changé d'état : les listes relisent leurs glyphes.
        if (forced || changed) router.refresh()
        if (signature.current === next) return
        signature.current = next
        setRuns(result.value)
      }
      readActiveJobRuns().then(settle, () => {
        settle(null)
      })
    },
    [router],
  )

  useEffect(() => {
    const requests = request
    const tick = () => {
      if (document.visibilityState === "visible") refresh()
    }
    refresh()
    const timer = window.setInterval(tick, POLL_MS)
    document.addEventListener("visibilitychange", tick)
    return () => {
      // Une réponse en vol après le démontage est ignorée.
      requests.current++
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [refresh])

  const value = useMemo(() => ({ runs, refresh }), [runs, refresh])
  return <ActiveRunsContext value={value}>{children}</ActiveRunsContext>
}
