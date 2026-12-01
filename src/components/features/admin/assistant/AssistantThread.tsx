"use client"

import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { ArrowDownIcon, Plus, Sparkles } from "lucide-react"
import { toast } from "sonner"

import { useAssistant } from "@/components/features/admin/agents/AgentPanelProvider"
import { AttachmentIcon } from "@/components/features/admin/agents/AttachmentIcon"
import { ChatPrompt } from "@/components/features/admin/agents/ChatPrompt"
import { FloatingPanel } from "@/components/features/admin/agents/FloatingPanel"
import { PageMarker } from "@/components/features/admin/agents/PageMarker"
import {
  RUN_STATUS_ICONS,
  RUN_STATUS_TONES,
} from "@/components/features/admin/agents/run-status-display"
import { StreamingMarkdown } from "@/components/features/admin/agents/StreamingMarkdown"
import type { ThreadToasts } from "@/components/features/admin/agents/ThreadContentItem"
import { RetryMarker, STREAM_LOST_TEXT } from "@/components/features/admin/agents/ThreadErrorMarker"
import { reportResult, ThreadItems } from "@/components/features/admin/agents/ThreadItems"
import { useRunEvents } from "@/components/features/admin/agents/use-run-events"
import { usePageRecordId } from "@/components/features/admin/detail/page-record"
import {
  Attachment,
  AttachmentContent,
  AttachmentGroup,
  AttachmentMedia,
  AttachmentTitle,
} from "@/components/ui/attachment"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button } from "@/components/ui/button"
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker"
import { Message, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { adminPageTitleOf } from "@/lib/admin/page-title"
import { ADMIN_CONVERSATIONS_PATH } from "@/lib/admin/routes"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { failedRunText } from "@/lib/agent-jobs/run-display"
import { reduceThread, type Thread } from "@/lib/agent-jobs/thread"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import type { AssistantConversationId } from "@/lib/ids"
import { answerJobRun } from "@/server/actions/agent-jobs"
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
import type { StoredTurn } from "@/server/queries/conversations"

import { usePromptAttachments } from "./use-prompt-attachments"

const NO_RUN_IDS: readonly string[] = []

// Clé gardée tant que le même envoi n'a pas abouti : un nouvel essai après un délai dépassé rejoue le run déjà créé
// chez agent-os au lieu d'en ouvrir un second
const messageKeys = createIdempotencyKeys()

const ASSISTANT_TOASTS: ThreadToasts = {
  answered: { title: "Réponse envoyée", description: "L'assistant reprend." },
  approved: { title: "Outil autorisé", description: "L'assistant reprend." },
  denied: { title: "Outil refusé", description: "L'assistant continue sans lui." },
}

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

function TurnPageMarker({ title }: { title: string }) {
  return <PageMarker>Page : {title}</PageMarker>
}

function SeparatorMarker({ children }: { children: string }) {
  return (
    <Marker variant="separator">
      <MarkerContent>{children}</MarkerContent>
    </Marker>
  )
}

function outcomeMarker(turn: StoredTurn): ReactNode {
  switch (turn.outcome) {
    case "DONE":
    case null:
      return null
    case "INTERRUPTED":
      return <SeparatorMarker>Tour arrêté</SeparatorMarker>
    case "FAILED": {
      const Icon = RUN_STATUS_ICONS.failed
      return (
        <Marker>
          <MarkerIcon className={RUN_STATUS_TONES.failed}>
            <Icon />
          </MarkerIcon>
          <MarkerContent>{failedRunText(turn.failureReason, turn.quotaResetsAt)}</MarkerContent>
        </Marker>
      )
    }
    case "EXPIRED":
      return (
        <Marker>
          <MarkerContent>Réponse expirée</MarkerContent>
        </Marker>
      )
    default:
      return assertNever(turn.outcome)
  }
}

interface TurnProps {
  turn: StoredTurn
  previousPage: string
  first: boolean
  /** Fil en direct du tour actif, à la place de sa réponse enregistrée. */
  live: ReactNode
}

function TurnAttachment({ name }: { name: string }) {
  return (
    <Attachment size="sm">
      <AttachmentMedia>
        <AttachmentIcon name={name} />
      </AttachmentMedia>
      <AttachmentContent>
        <AttachmentTitle>{name}</AttachmentTitle>
      </AttachmentContent>
    </Attachment>
  )
}

function Turn({ turn, previousPage, first, live }: TurnProps) {
  const outcome = outcomeMarker(turn)

  return (
    <>
      {turn.page === previousPage ? null : (
        <MessageScrollerItem>
          <TurnPageMarker title={turn.page} />
        </MessageScrollerItem>
      )}
      <MessageScrollerItem>
        <Message align="end">
          <MessageContent>
            {/* Un message fait d'une pièce seule n'a pas de bulle vide */}
            {turn.message === "" ? null : (
              <Bubble variant="muted">
                <BubbleContent className="whitespace-pre-wrap">{turn.message}</BubbleContent>
              </Bubble>
            )}
            {turn.attachmentNames.length === 0 ? null : (
              <AttachmentGroup className="max-w-full">
                {turn.attachmentNames.map((name, index) => (
                  // Deux pièces peuvent porter le même nom : le rang les distingue
                  <TurnAttachment key={`${index}-${name}`} name={name} />
                ))}
              </AttachmentGroup>
            )}
          </MessageContent>
        </Message>
      </MessageScrollerItem>
      {turn.newSession && !first ? (
        <MessageScrollerItem>
          <Marker>
            <MarkerContent>
              L&apos;assistant repart sans le contexte de la conversation
            </MarkerContent>
          </Marker>
        </MessageScrollerItem>
      ) : null}
      {live ?? (
        <>
          {turn.reply ? (
            <MessageScrollerItem>
              <Message>
                <MessageContent>
                  <StreamingMarkdown markdown={turn.reply} />
                </MessageContent>
              </Message>
            </MessageScrollerItem>
          ) : null}
          {outcome === null ? null : <MessageScrollerItem>{outcome}</MessageScrollerItem>}
        </>
      )}
    </>
  )
}

/** Fenêtre de l'assistant : la conversation retenue (tours réglés, tour actif en direct) et sa saisie. */
export function AssistantPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const pageRecordId = usePageRecordId()
  const { conversation, startNew, attach } = useAssistant()
  const conversationId = conversation?.id ?? null
  const attachments = usePromptAttachments()

  const [view, setView] = useState<AssistantConversationView | null>(null)
  const [reloads, setReloads] = useState(0)
  // Run dont le règlement a échoué : la saisie reste fermée, le fil dit pourquoi
  const [unsettledRunId, setUnsettledRunId] = useState<string | null>(null)
  // Lecture refusée sans que la conversation ait disparu (agent-os injoignable) : la fenêtre la garde
  const [readFailure, setReadFailure] = useState<{
    readonly conversationId: AssistantConversationId
    readonly message: string
  } | null>(null)
  // Un double Entrée partirait avant le rendu qui désactive l'envoi
  const sending = useRef(false)
  // Conversation affichée à la réponse d'un envoi, qui peut arriver après un « Nouvelle »
  const latestConversationId = useRef(conversationId)

  useEffect(() => {
    latestConversationId.current = conversationId
  }, [conversationId])

  const reload = () => {
    setReloads((count) => count + 1)
  }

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
  const thread = useMemo(
    // Les événements des tours déjà réglés restent dans le flux : seul le tour actif compte
    () =>
      reduceThread(
        entries.filter((entry) => entry.runId === activeRunId),
        { quotaResetsAt: null },
      ),
    [entries, activeRunId],
  )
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

  const guarded =
    (run: (text: string) => Promise<boolean>) =>
    async (text: string): Promise<boolean> => {
      if (sending.current) return false
      sending.current = true
      try {
        return await run(text)
      } finally {
        sending.current = false
      }
    }

  const send = guarded(async (text) => {
    const sent = attachments.items.flatMap((item) => (item.state === "done" ? [item] : []))
    const sentKeys = new Set(sent.map(({ key }) => key))
    const scope = JSON.stringify([conversationId, text, sent.map(({ id }) => id)])
    const result = await sendAssistantMessage({
      conversationId,
      text,
      pathname,
      detailId: pageRecordId,
      attachments: sent.map(({ id, name }) => ({ id, name })),
      idempotencyKey: messageKeys.keyFor(scope),
    })
    if (!result.ok) {
      toast.error(result.message)
      switch (result.reason) {
        case "attachment_unavailable":
          attachments.dropSent(sentKeys)
          break
        case "gone":
        case "expired":
          startNew()
          break
        case "invalid_request":
        case "agent_os":
          break
        default:
          assertNever(result.reason)
      }
      return false
    }

    messageKeys.forget(scope)
    attachments.clearSent(sentKeys)
    if (result.value.conversationId === conversationId) reload()
    // La fenêtre est passée à une autre conversation pendant l'envoi : elle la garde
    else if (latestConversationId.current === conversationId) attach(result.value.conversationId)
    return true
  })

  const answer = (runId: string, question: string) =>
    guarded(async (text) =>
      reportResult(
        await answerJobRun(runId, { [question]: { kind: "text", text } }),
        ASSISTANT_TOASTS.answered,
        reload,
      ),
    )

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
  // Une seule saisie quel que soit le mode : le texte en cours survit au passage d'un mode à l'autre
  const prompt = (
    <ChatPrompt
      placeholder="Écrire à l'assistant…"
      attachments={attachments}
      // Une réponse à une question ne porte pas de pièce : celles ajoutées partent avec le message suivant
      textOnly={mode.kind === "answer"}
      disabled={mode.kind === "closed"}
      onSend={mode.kind === "answer" ? answer(mode.runId, mode.question) : send}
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
      <MessageScrollerProvider autoScroll>
        <MessageScroller>
          <MessageScrollerViewport>
            <MessageScrollerContent className="gap-4 p-3">
              {header === null ? null : <MessageScrollerItem>{header}</MessageScrollerItem>}
              {shown?.turns.map((turn, index, turns) => (
                <Turn
                  key={turn.runId}
                  turn={turn}
                  previousPage={turns[index - 1]?.page ?? shown.startPage}
                  first={index === 0}
                  live={
                    turn.runId === activeRunId ? (
                      <ThreadItems
                        items={liveItems}
                        pending={thread.pending}
                        runId={turn.runId}
                        proposalIcon={Sparkles}
                        onConflict={reload}
                        toasts={ASSISTANT_TOASTS}
                      />
                    ) : null
                  }
                />
              ))}
              {failure === null ? null : (
                <MessageScrollerItem>
                  <RetryMarker onRetry={retry}>{failure}</RetryMarker>
                </MessageScrollerItem>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton>
            <ArrowDownIcon />
            <span className="sr-only">Aller à la fin</span>
          </MessageScrollerButton>
        </MessageScroller>
      </MessageScrollerProvider>
    </FloatingPanel>
  )
}
