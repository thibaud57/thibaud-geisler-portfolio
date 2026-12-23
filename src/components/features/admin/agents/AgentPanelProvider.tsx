"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"
import dynamic from "next/dynamic"

import type { CrmJob } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import type { AssistantConversationId } from "@/lib/ids"

import { DevRunThread, type OpenDevRun } from "./DevRunThread"
import { JobThread } from "./JobThread"

// Chargée au premier clic. Sa propre frontière `Suspense` (sans rendu serveur) évite que l'attente du module
// remonte au squelette du layout
const AssistantPanel = dynamic(
  () =>
    import("@/components/features/admin/assistant/AssistantThread").then((m) => m.AssistantPanel),
  { ssr: false },
)

interface OpenJobThread {
  readonly runId: string
  readonly from: string
  readonly target: string | null
  readonly job: CrmJob
}

interface JobThreadContextValue {
  open: (input: OpenJobThread) => void
  close: () => void
}

interface DevRunThreadContextValue {
  open: (run: OpenDevRun) => void
  /** Remonte le fil ouvert sur ce run, sans effet s'il n'est pas affiché : une relance garde son identifiant. */
  reopen: (runId: string) => void
  /** Ferme le fil de ce run, sans effet s'il n'est pas affiché. */
  close: (runId: string) => void
}

/** `started` : née dans la fenêtre, à son premier envoi ; `resumed` : rouverte depuis la liste des conversations. */
type ConversationOrigin = "started" | "resumed"

interface OpenConversation {
  readonly id: AssistantConversationId
  readonly origin: ConversationOrigin
}

interface AssistantContextValue {
  readonly isOpen: boolean
  readonly conversation: OpenConversation | null
  toggle: () => void
  resume: (id: AssistantConversationId) => void
  startNew: () => void
  attach: (id: AssistantConversationId) => void
}

// Une seule fenêtre : elle montre le fil d'un job, celui d'un run de dev ou l'assistant, jamais deux à la fois
type Panel =
  | { readonly kind: "closed" }
  | { readonly kind: "job"; readonly thread: OpenJobThread }
  // `opening` change la clé du fil : un flux qui a reçu `end` ne se rouvre pas, seul un remontage le relit
  | { readonly kind: "dev"; readonly run: OpenDevRun; readonly opening: number }
  | { readonly kind: "assistant" }

const CLOSED: Panel = { kind: "closed" }
const ASSISTANT: Panel = { kind: "assistant" }

const JobThreadContext = createContext<JobThreadContextValue | null>(null)
const DevRunThreadContext = createContext<DevRunThreadContextValue | null>(null)
const AssistantContext = createContext<AssistantContextValue | null>(null)

export function useJobThread(): JobThreadContextValue {
  const context = useContext(JobThreadContext)
  if (!context) throw new Error("useJobThread must be used within an AgentPanelProvider.")
  return context
}

export function useDevRunThread(): DevRunThreadContextValue {
  const context = useContext(DevRunThreadContext)
  if (!context) throw new Error("useDevRunThread must be used within an AgentPanelProvider.")
  return context
}

export function useAssistant(): AssistantContextValue {
  const context = useContext(AssistantContext)
  if (!context) throw new Error("useAssistant must be used within an AgentPanelProvider.")
  return context
}

interface AgentPanelProps {
  panel: Panel
  onRestart: (runId: string) => void
  onClose: () => void
}

function AgentPanel({ panel, onRestart, onClose }: AgentPanelProps) {
  switch (panel.kind) {
    case "closed":
      return null
    case "job":
      // Un nouvel open remplace le fil ouvert : la clé le remonte sur son run
      return <JobThread key={panel.thread.runId} {...panel.thread} onClose={onClose} />
    case "dev":
      return (
        <DevRunThread
          key={`${panel.run.runId}:${panel.opening}`}
          run={panel.run}
          onRestart={onRestart}
          onClose={onClose}
        />
      )
    case "assistant":
      return <AssistantPanel onClose={onClose} />
    default:
      return assertNever(panel)
  }
}

export function AgentPanelProvider({ children }: { children: ReactNode }) {
  const [panel, setPanel] = useState<Panel>(CLOSED)
  // Hors de `panel` : la conversation survit au fil d'un job qui prend la fenêtre, et l'assistant la retrouve
  const [conversation, setConversation] = useState<OpenConversation | null>(null)

  const jobThread = useMemo<JobThreadContextValue>(
    () => ({
      open: (thread) => {
        setPanel({ kind: "job", thread })
      },
      close: () => {
        setPanel(CLOSED)
      },
    }),
    [],
  )

  const devRunThread = useMemo<DevRunThreadContextValue>(
    () => ({
      open: (run) => {
        setPanel((current) => ({
          kind: "dev",
          run,
          opening: current.kind === "dev" ? current.opening + 1 : 0,
        }))
      },
      reopen: (runId) => {
        setPanel((current) =>
          current.kind === "dev" && current.run.runId === runId
            ? { ...current, opening: current.opening + 1 }
            : current,
        )
      },
      close: (runId) => {
        setPanel((current) =>
          current.kind === "dev" && current.run.runId === runId ? CLOSED : current,
        )
      },
    }),
    [],
  )

  const isOpen = panel.kind === "assistant"
  const assistant = useMemo<AssistantContextValue>(
    () => ({
      isOpen,
      conversation,
      // Maquette `toggleAssistant` : depuis le fil d'un run, rend la fenêtre à l'assistant
      toggle: () => {
        setPanel((current) => (current.kind === "assistant" ? CLOSED : ASSISTANT))
      },
      resume: (id) => {
        setConversation({ id, origin: "resumed" })
        setPanel(ASSISTANT)
      },
      startNew: () => {
        setConversation(null)
      },
      attach: (id) => {
        setConversation({ id, origin: "started" })
      },
    }),
    [isOpen, conversation],
  )

  return (
    <JobThreadContext value={jobThread}>
      <DevRunThreadContext value={devRunThread}>
        <AssistantContext value={assistant}>
          {children}
          <AgentPanel panel={panel} onRestart={devRunThread.reopen} onClose={jobThread.close} />
        </AssistantContext>
      </DevRunThreadContext>
    </JobThreadContext>
  )
}
