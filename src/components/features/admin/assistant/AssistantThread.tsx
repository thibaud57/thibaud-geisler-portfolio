"use client"

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { usePathname, useRouter } from "next/navigation"
import { Plus, Sparkles } from "lucide-react"
import { toast } from "sonner"

import { useAssistant } from "@/components/features/admin/agents/AgentPanelProvider"
import { ChatPrompt } from "@/components/features/admin/agents/ChatPrompt"
import { FloatingPanel } from "@/components/features/admin/agents/FloatingPanel"
import { RunProgressStrip } from "@/components/features/admin/agents/RunProgressStrip"
import { RetryMarker, STREAM_LOST_TEXT } from "@/components/features/admin/agents/ThreadErrorMarker"
import { answerWithText } from "@/components/features/admin/agents/ThreadItems"
import { SeparatorMarker, WorkingMarker } from "@/components/features/admin/agents/ThreadMarker"
import { ThreadScroller } from "@/components/features/admin/agents/ThreadScroller"
import {
  usePromptDraft,
  type Delivery,
  type SentPiece,
} from "@/components/features/admin/agents/use-prompt-draft"
import { useRunEvents } from "@/components/features/admin/agents/use-run-events"
import { useThreadActivity } from "@/components/features/admin/agents/use-thread-activity"
import { usePageRecord } from "@/components/features/admin/detail/page-record"
import { Button } from "@/components/ui/button"
import { MessageScrollerItem } from "@/components/ui/message-scroller"
import { adminPageTitleOf } from "@/lib/admin/page-title"
import { ADMIN_CONVERSATIONS_PATH } from "@/lib/admin/routes"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { reduceThread, type Thread } from "@/lib/agent-jobs/thread"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { runTimesOf } from "@/lib/dev/run-progress"
import type { AssistantConversationId } from "@/lib/ids"
import {
  readAssistantConversation,
  sendAssistantMessage,
  settleAssistantTurn,
  stopAssistantTurn,
} from "@/server/actions/assistant"
import type {
  AssistantActionResult,
  AssistantConversationView,
  AssistantRefusal,
} from "@/server/actions/assistant.types"

import { ASSISTANT_TOASTS, AssistantTurn, TurnPageMarker } from "./AssistantTurn"

const NO_RUN_IDS: readonly string[] = []

// Clé gardée tant que le même envoi n'a pas abouti : un nouvel essai après un délai dépassé rejoue le run déjà créé
// chez agent-os au lieu d'en ouvrir un second
const messageKeys = createIdempotencyKeys()

type PromptMode =
  | { kind: "send" }
  | { kind: "answer"; runId: string; question: string }
  | { kind: "stop"; conversationId: AssistantConversationId }
  | { kind: "closed" }

/**
 * Saisie selon le tour actif : envoi entre deux tours, « Arrêter » pendant qu'il tourne, réponse à sa question.
 * Un accord, un questionnaire (répondu par sa carte), un tour pas encore lu ou fini en attente de règlement la ferment.
 */
function promptModeOf(shown: AssistantConversationView | null, thread: Thread): PromptMode {
  const runId = shown?.activeRunId ?? null
  if (shown === null || runId === null) return { kind: "send" }

  switch (thread.status) {
    case "queued":
    case "running":
      return { kind: "stop", conversationId: shown.id }
    case "waiting":
      return thread.pending.kind === "question"
        ? { kind: "answer", runId, question: thread.pending.question }
        : { kind: "closed" }
    case "done":
    case "failed":
    case "interrupted":
    case null:
      return { kind: "closed" }
    default:
      return assertNever(thread.status)
  }
}

export function AssistantPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const records = usePageRecord()
  const { conversation, startNew, attach } = useAssistant()
  const conversationId = conversation?.id ?? null
  const promptProps = usePromptDraft()

  const [view, setView] = useState<AssistantConversationView | null>(null)
  const [reloads, setReloads] = useState(0)
  // Run dont le règlement a échoué : la saisie reste fermée, le fil dit pourquoi
  const [unsettledRunId, setUnsettledRunId] = useState<string | null>(null)
  // Lecture refusée sans que la conversation ait disparu (agent-os injoignable) : la fenêtre la garde
  const [readFailure, setReadFailure] = useState<{
    readonly conversationId: AssistantConversationId
    readonly message: string
  } | null>(null)
  // Conversation affichée à la réponse d'un envoi, qui peut arriver après un « Nouvelle »
  const latestConversationId = useRef(conversationId)

  useEffect(() => {
    latestConversationId.current = conversationId
  }, [conversationId])

  // Identité stable : le fil mémoïsé la reçoit
  const reload = useCallback(() => {
    setReloads((count) => count + 1)
  }, [])

  const onReadFailed = useEffectEvent((id: AssistantConversationId, refusal: AssistantRefusal) => {
    toast.error(refusal.message)
    switch (refusal.reason) {
      case "gone":
      case "expired":
        startNew()
        return
      case "invalid_request":
      case "attachment_unavailable":
      case "agent_os":
        setReadFailure({ conversationId: id, message: refusal.message })
        return
      default:
        assertNever(refusal.reason)
    }
  })

  useEffect(() => {
    if (conversationId === null) return
    let ignore = false
    void readAssistantConversation(conversationId).then((result) => {
      if (ignore) return
      if (result.ok) {
        setView(result.value)
        setReadFailure(null)
      } else {
        onReadFailed(conversationId, result)
      }
    })
    return () => {
      ignore = true
    }
  }, [conversationId, reloads])

  // Une conversation en cours de lecture n'affiche pas la précédente
  const shown = conversationId !== null && view?.id === conversationId ? view : null
  const activeRunId = shown?.activeRunId ?? null

  const runIds = useMemo(() => (activeRunId === null ? NO_RUN_IDS : [activeRunId]), [activeRunId])
  const { entries, failed: streamFailed, retry: retryStream } = useRunEvents(runIds)
  // Les événements des tours déjà réglés restent dans le flux : seul le tour actif compte
  const activeEntries = useMemo(
    () => entries.filter((entry) => entry.runId === activeRunId),
    [entries, activeRunId],
  )
  const thread = useMemo(
    () => reduceThread(activeEntries, { quotaResetsAt: null }),
    [activeEntries],
  )
  const activity = useThreadActivity(thread, streamFailed)
  // Le statut final d'un job renvoie à son bouton : le marqueur du tour réglé le remplace à la relecture
  const liveItems = useMemo(
    () => thread.items.filter((item) => item.kind !== "status" || item.status === "queued"),
    [thread.items],
  )

  // La liste des conversations montre le compte de messages du tour réglé : elle seule se recharge
  const onSettled = useEffectEvent((runId: string, result: AssistantActionResult<null>) => {
    if (!result.ok) {
      toast.error(result.message)
      setUnsettledRunId(runId)
      return
    }
    reload()
    if (pathname === ADMIN_CONVERSATIONS_PATH) router.refresh()
  })

  const finished = thread.status !== null && !isActiveRunStatus(thread.status)
  // La réponse enregistrée, d'un seul bloc, reprend le composant du dernier texte écrit en direct : sur celui
  // du premier, la suite du tour se retaperait. Après une réponse tapée, ce texte suit la bulle, dans un autre
  // message : elle se monte alors à neuf, entière. Son rang se relève une fois, à la fin du tour
  const [replyRanks, setReplyRanks] = useState<ReadonlyMap<string, number>>(new Map())
  if (finished && activeRunId !== null && !replyRanks.has(activeRunId)) {
    const texts = thread.items.filter((item) => item.kind === "text")
    setReplyRanks(new Map(replyRanks).set(activeRunId, Math.max(0, texts.length - 1)))
  }
  useEffect(() => {
    if (activeRunId === null || !finished) return
    let ignore = false
    void settleAssistantTurn(activeRunId).then((result) => {
      if (!ignore) onSettled(activeRunId, result)
    })
    return () => {
      ignore = true
    }
  }, [activeRunId, finished])

  // La relecture règle les tours restés en attente : le règlement ne repart pas une seconde fois ici
  const retry = () => {
    setReadFailure(null)
    setUnsettledRunId(null)
    retryStream()
    reload()
  }

  const stop = (id: AssistantConversationId) => () => {
    void stopAssistantTurn(id).then((result) => {
      if (!result.ok) toast.error(result.message)
    })
  }

  const failure =
    readFailure?.conversationId === conversationId
      ? readFailure.message
      : activeRunId !== null && (streamFailed || unsettledRunId === activeRunId)
        ? STREAM_LOST_TEXT
        : null

  const mode = promptModeOf(shown, thread)

  const send = async (text: string, pieces: readonly SentPiece[]): Promise<Delivery> => {
    const scope = JSON.stringify([conversationId, text, pieces.map(({ id }) => id)])
    const result = await sendAssistantMessage({
      conversationId,
      text,
      pathname,
      detailId: records.detail?.id ?? null,
      detailEntity: records.detail?.entity ?? undefined,
      pageRecord: records.page,
      attachments: pieces.map(({ id, name }) => ({ id, name })),
      idempotencyKey: messageKeys.keyFor(scope),
    })
    if (!result.ok) {
      toast.error(result.message)
      switch (result.reason) {
        case "gone":
        case "expired":
          startNew()
          break
        case "attachment_unavailable":
        case "invalid_request":
        case "agent_os":
          break
        default:
          assertNever(result.reason)
      }
      return result
    }

    messageKeys.forget(scope)
    if (result.value.conversationId === conversationId) reload()
    // La fenêtre est passée à une autre conversation pendant l'envoi : elle la garde
    else if (latestConversationId.current === conversationId) attach(result.value.conversationId)
    return result
  }

  const deliver = (text: string, pieces: readonly SentPiece[]): Promise<Delivery> => {
    switch (mode.kind) {
      case "send":
        return send(text, pieces)
      case "answer":
        return answerWithText(
          {
            runId: mode.runId,
            question: mode.question,
            text,
            attachmentIds: pieces.map(({ id }) => id),
          },
          ASSISTANT_TOASTS.answered,
          reload,
        )
      // La saisie est fermée ou offre « Arrêter » : elle n'envoie rien
      case "stop":
      case "closed":
        return Promise.resolve({ ok: false })
      default:
        return assertNever(mode)
    }
  }

  // Une seule saisie quel que soit le mode : le texte en cours survit au passage d'un mode à l'autre
  const prompt = (
    <ChatPrompt
      {...promptProps(deliver)}
      placeholder="Écrire à l'assistant…"
      // Une réponse exige un texte, un message libre part aussi fait de pièces seules
      requireText={mode.kind === "answer"}
      disabled={mode.kind === "closed"}
      onStop={mode.kind === "stop" ? stop(mode.conversationId) : undefined}
    />
  )

  const header = ((): ReactNode => {
    if (conversation === null) return <TurnPageMarker title={adminPageTitleOf(pathname)} />
    if (shown === null) return null
    return conversation.origin === "started" ? (
      <TurnPageMarker title={shown.startPage} />
    ) : (
      <SeparatorMarker>{`Reprise · commencée depuis ${shown.startPage}`}</SeparatorMarker>
    )
  })()

  return (
    <FloatingPanel
      title="Assistant"
      icon={<Sparkles />}
      actions={
        <Button variant="ghost" size="xs" onClick={startNew}>
          <Plus className="size-3.5" />
          Nouvelle
        </Button>
      }
      footer={prompt}
      onClose={onClose}
    >
      <RunProgressStrip
        tasks={thread.tasks}
        times={runTimesOf(activeEntries)}
        working={thread.status === "running"}
      />
      <ThreadScroller busy={activity === "writing"}>
        {header === null ? null : <MessageScrollerItem>{header}</MessageScrollerItem>}
        {shown?.turns.map((turn, index, turns) => (
          <AssistantTurn
            key={turn.runId}
            turn={turn}
            previousPage={turns[index - 1]?.page ?? shown.startPage}
            first={index === 0}
            live={turn.runId === activeRunId ? { items: liveItems, pending: thread.pending } : null}
            replyRank={replyRanks.get(turn.runId) ?? 0}
            onConflict={reload}
          />
        ))}
        {activity === "working" ? (
          <MessageScrollerItem>
            <WorkingMarker label="L'assistant travaille…" />
          </MessageScrollerItem>
        ) : null}
        {failure === null ? null : (
          <MessageScrollerItem>
            <RetryMarker onRetry={retry}>{failure}</RetryMarker>
          </MessageScrollerItem>
        )}
      </ThreadScroller>
    </FloatingPanel>
  )
}
