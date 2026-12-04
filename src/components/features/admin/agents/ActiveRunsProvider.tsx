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
import { ACTIVE_RUNS_PATH, activeRunsResponseSchema } from "@/lib/schemas/active-runs"

const POLL_MS = 15_000

type RunsRead =
  | { readonly kind: "runs"; readonly runs: readonly ActiveJobRun[] }
  // agent-os injoignable (503) ou réseau coupé : la lecture suivante retente.
  | { readonly kind: "unavailable" }
  // Session perdue (401, ou redirection du proxy vers la connexion) : plus rien à lire avant un rechargement.
  | { readonly kind: "signed-out" }

const UNAVAILABLE = { kind: "unavailable" } as const satisfies RunsRead

async function readActiveRuns(signal: AbortSignal): Promise<RunsRead> {
  const response = await fetch(ACTIVE_RUNS_PATH, { cache: "no-store", redirect: "manual", signal })
  if (response.status === 401 || response.type === "opaqueredirect") return { kind: "signed-out" }
  if (!response.ok) return UNAVAILABLE
  const body = activeRunsResponseSchema.safeParse(await response.json())
  return body.success && body.data.ok ? { kind: "runs", runs: body.data.runs } : UNAVAILABLE
}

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
  const signedOut = useRef(false)
  // Coupe les lectures en vol au démontage : une réponse 401 arrivée après la déconnexion ne s'affiche pas en console.
  const aborter = useRef<AbortController | null>(null)

  const refresh = useCallback(
    ({ force = false }: { force?: boolean } = {}) => {
      const signal = aborter.current?.signal
      if (signedOut.current || signal === undefined) return
      const id = ++request.current
      pendingForce.current ||= force
      const settle = (read: RunsRead) => {
        if (id !== request.current) return
        const forced = pendingForce.current
        pendingForce.current = false
        // Lecture impossible : la dernière reste affichée, rien d'inventé.
        if (read.kind !== "runs") {
          signedOut.current = read.kind === "signed-out"
          if (forced) router.refresh()
          return
        }
        const next = signatureOf(read.runs)
        const changed = signature.current !== null && signature.current !== next
        // Un run a changé d'état : les listes relisent leurs glyphes.
        if (forced || changed) router.refresh()
        if (signature.current === next) return
        signature.current = next
        setRuns(read.runs)
      }
      readActiveRuns(signal).then(settle, () => {
        settle(UNAVAILABLE)
      })
    },
    [router],
  )

  useEffect(() => {
    const requests = request
    const controller = new AbortController()
    aborter.current = controller
    const tick = () => {
      if (document.visibilityState === "visible") refresh()
    }
    refresh()
    const timer = window.setInterval(tick, POLL_MS)
    document.addEventListener("visibilitychange", tick)
    return () => {
      // Une réponse en vol après le démontage est ignorée.
      requests.current++
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [refresh])

  const value = useMemo(() => ({ runs, refresh }), [runs, refresh])
  return <ActiveRunsContext value={value}>{children}</ActiveRunsContext>
}
