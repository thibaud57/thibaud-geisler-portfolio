"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"
import dynamic from "next/dynamic"

import type { CrmJob } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import type { AssistantConversationId } from "@/lib/ids"

import { JobThread } from "./JobThread"

// Chargée au premier clic : le fil de l'assistant ne pèse pas sur chaque page de l'espace admin. Sa propre frontière
// `Suspense` (sans rendu serveur) évite que l'attente du module remonte au squelette du layout
const AssistantPanel = dynamic(
  () =>
    import("@/components/features/admin/assistant/AssistantThread").then((m) => m.AssistantPanel),
  { ssr: false },
)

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

/** `started` : née dans la fenêtre, à son premier envoi ; `resumed` : rouverte depuis la liste des conversations. */
export type ConversationOrigin = "started" | "resumed"

export interface OpenConversation {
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

// Une seule fenêtre : elle montre le fil d'un job ou l'assistant, jamais les deux
type Panel =
  | { readonly kind: "closed" }
  | { readonly kind: "job"; readonly thread: OpenJobThread }
  | { readonly kind: "assistant" }

const CLOSED: Panel = { kind: "closed" }
const ASSISTANT: Panel = { kind: "assistant" }

const JobThreadContext = createContext<JobThreadContextValue | null>(null)
const AssistantContext = createContext<AssistantContextValue | null>(null)

export function useJobThread(): JobThreadContextValue {
  const context = useContext(JobThreadContext)
  if (!context) throw new Error("useJobThread must be used within an AgentPanelProvider.")
  return context
}

export function useAssistant(): AssistantContextValue {
  const context = useContext(AssistantContext)
  if (!context) throw new Error("useAssistant must be used within an AgentPanelProvider.")
  return context
}

function AgentPanel({ panel, onClose }: { panel: Panel; onClose: () => void }) {
  switch (panel.kind) {
    case "closed":
      return null
    case "job":
      // Un nouvel open remplace le fil ouvert : la clé le remonte sur son run
      return <JobThread key={panel.thread.runId} {...panel.thread} onClose={onClose} />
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

  const isOpen = panel.kind === "assistant"
  const assistant = useMemo<AssistantContextValue>(
    () => ({
      isOpen,
      conversation,
      // Le bouton d'en-tête rend à l'assistant une fenêtre qui montre le fil d'un job (maquette `toggleAssistant`)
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
      <AssistantContext value={assistant}>
        {children}
        <AgentPanel panel={panel} onClose={jobThread.close} />
      </AssistantContext>
    </JobThreadContext>
  )
}
