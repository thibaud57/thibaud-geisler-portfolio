"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { History } from "lucide-react"

import { ChatPrompt } from "@/components/features/admin/agents/ChatPrompt"
import { IconMarker } from "@/components/features/admin/agents/PageMarker"
import { OwnerTurn } from "@/components/features/admin/agents/OwnerTurn"
import { RunThreadBody } from "@/components/features/admin/agents/RunThreadBody"
import { SESSION_TOASTS } from "@/components/features/admin/agents/ThreadContentItem"
import { sendFollowUp, threadDeliveryOf } from "@/components/features/admin/agents/thread-delivery"
import { ThreadItems } from "@/components/features/admin/agents/ThreadItems"
import { SeparatorMarker } from "@/components/features/admin/agents/ThreadMarker"
import { ThreadScroller } from "@/components/features/admin/agents/ThreadScroller"
import {
  useRefreshOnRunStatus,
  type RunChain,
} from "@/components/features/admin/agents/use-job-chain"
import type { Delivery, usePromptDraft } from "@/components/features/admin/agents/use-prompt-draft"
import { useReopenOnRestart } from "@/components/features/admin/agents/use-reopen-on-restart"
import { useThreadActivity } from "@/components/features/admin/agents/use-thread-activity"
import { Card } from "@/components/ui/card"
import { MessageScrollerItem } from "@/components/ui/message-scroller"
import { joinParts } from "@/lib/agent-jobs/jobs"
import { runPromptModeOf } from "@/lib/agent-jobs/prompt-mode"
import { formatShortDateTime } from "@/lib/date-time"
import { isSessionRestarted, sessionInputOf } from "@/lib/dev/spec-session-view"
import { ownerInstructionsOf, SPEC_SESSION_ICONS } from "@/lib/dev/spec-sessions"
import { requestFollowUpAction } from "@/server/actions/dev-spec-sessions"
import type { SpecSessionView } from "@/server/queries/dev-spec-sessions"

const MESSAGE_SENT = { title: "Message envoyé", description: "La session reprend." }

// Hauteur de l'écran moins ce qui précède la card : le fil y défile, elle ne s'allonge pas avec lui
function ConversationCard({ footer, children }: { footer?: ReactNode; children: ReactNode }) {
  return (
    <Card className="h-[calc(100dvh-(--spacing(57.5)))] min-h-130 gap-0 py-0">
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      {footer === undefined ? null : <div className="border-t p-3">{footer}</div>}
    </Card>
  )
}

// agent-os n'émet aucun événement pour la consigne : elle vient de la session
function SessionOpening({ session }: { session: SpecSessionView }) {
  // Les adresses jointes à la consigne sont déjà dans « Sources »
  const instructions = ownerInstructionsOf(session.instructions ?? "", session.sourceNames)

  return (
    <>
      <MessageScrollerItem>
        <SeparatorMarker>
          {joinParts("Session lancée", formatShortDateTime(session.createdAt))}
        </SeparatorMarker>
      </MessageScrollerItem>
      {instructions === "" ? null : (
        <MessageScrollerItem>
          <OwnerTurn text={instructions} attachments={[]} runId={null} />
        </MessageScrollerItem>
      )}
    </>
  )
}

/** La session dont agent-os a purgé le run : ce que l'app en garde, sans flux ni saisie. */
export function PurgedConversation({ session }: { session: SpecSessionView }) {
  return (
    <ConversationCard>
      <ThreadScroller>
        <SessionOpening session={session} />
        <MessageScrollerItem>
          <IconMarker icon={History}>L&apos;échange n&apos;est gardé que 30 jours.</IconMarker>
        </MessageScrollerItem>
      </ThreadScroller>
    </ConversationCard>
  )
}

interface Props {
  session: SpecSessionView
  chain: RunChain
  /** Brouillon tenu par la page : il survit à un fil remonté. */
  promptProps: ReturnType<typeof usePromptDraft>
  /** Remonte le fil : un tour changé ailleurs, qu'il ne suit pas. */
  onRestart: () => void
  /** agent-os a refusé un message à ce run arrêté : la saisie et les lignes d'état le disent. */
  relaunchOnly: boolean
  onRelaunchOnly: () => void
}

export function SessionConversation({
  session,
  chain,
  promptProps,
  onRestart,
  relaunchOnly,
  onRelaunchOnly,
}: Props) {
  const {
    unreadable,
    thread,
    streamFailed,
    status,
    latestRunId,
    awaitingNewRun,
    replayed,
    reload,
    follow,
    reopen,
  } = chain
  const [sending, setSending] = useState(false)

  useRefreshOnRunStatus(thread.status, replayed)
  useReopenOnRestart(latestRunId, thread.status, onRestart)

  const seen = useRef(session)
  useEffect(() => {
    // Une suite en vol : son run n'est suivi qu'à la réponse, que la page relue peut devancer
    if (sending) return
    const previous = seen.current
    seen.current = session
    const followed = { runId: latestRunId, status: thread.status }
    if (isSessionRestarted(previous, session, followed)) onRestart()
  }, [sending, session, latestRunId, thread.status, onRestart])

  const activity = useThreadActivity(thread, streamFailed)
  const mode = runPromptModeOf(
    { unreadable, status, thread, awaitingNewRun },
    { followUps: true, restarts: true },
  )
  const input = sessionInputOf(mode, {
    abandoned: session.abandoned,
    pullRequest: session.pullRequest,
    relaunchOnly,
    pending: thread.pending.kind,
  })

  const sendMessage = async (text: string, attachmentIds: string[]): Promise<Delivery> => {
    setSending(true)
    try {
      const result = await sendFollowUp({
        runId: latestRunId,
        text,
        attachmentIds,
        send: (idempotencyKey) =>
          requestFollowUpAction(session.id, text, idempotencyKey, attachmentIds),
        done: MESSAGE_SENT,
        onConflict: reload,
      })
      if ("relaunchOnly" in result) onRelaunchOnly()
      if (result.ok) {
        // Le même run relancé a son flux clos : le suivre ne le rouvrirait pas
        if (result.value.runId === latestRunId) reopen(latestRunId)
        else follow(result.value.runId)
      }
      return result
    } finally {
      setSending(false)
    }
  }

  const deliver = threadDeliveryOf({
    mode,
    runId: latestRunId,
    answered: SESSION_TOASTS.answered,
    onConflict: reload,
    followUp: sendMessage,
  })

  // La région d'état reste montée, vide tant que la saisie est là : une fermeture qui suit un refus est annoncée
  const footer =
    input.kind === "none" ? undefined : (
      <>
        {input.kind === "open" ? (
          <ChatPrompt
            {...promptProps(deliver)}
            placeholder={input.placeholder}
            hold={input.hold}
            requireText
          />
        ) : null}
        <p role="status" className="text-center text-sm text-muted-foreground">
          {input.kind === "closed" ? input.reason : null}
        </p>
      </>
    )

  return (
    <ConversationCard footer={footer}>
      <RunThreadBody
        activity={activity}
        workingLabel="Le run travaille…"
        unreadable={unreadable}
        streamFailed={streamFailed}
      >
        <SessionOpening session={session} />
        <ThreadItems
          items={thread.items}
          pending={thread.pending}
          runId={latestRunId}
          proposalIcon={SPEC_SESSION_ICONS[session.type]}
          onConflict={reload}
          toasts={SESSION_TOASTS}
        />
      </RunThreadBody>
    </ConversationCard>
  )
}
