"use client"

import type { Route } from "next"

import { ExternalUrl } from "@/components/features/admin/display/ExternalUrl"
import { RecordLink } from "@/components/features/admin/display/record-links"
import { MessageScrollerItem } from "@/components/ui/message-scroller"
import { runPromptModeOf } from "@/lib/agent-jobs/prompt-mode"
import type { ThreadStatusTexts } from "@/lib/agent-jobs/thread"
import { assertNever } from "@/lib/assert-never"
import type { IconComponent } from "@/lib/icons"

import { ChatPrompt } from "./ChatPrompt"
import { IconMarker, PageMarker } from "./PageMarker"
import { RunThreadFrame, type RunStopTexts } from "./RunThreadFrame"
import { DEV_RUN_TOASTS } from "./ThreadContentItem"
import { answerWithText, ThreadItems } from "./ThreadItems"
import { useRefreshOnRunStatus, useRunChain } from "./use-job-chain"
import { usePromptDraft, type Delivery, type SentPiece } from "./use-prompt-draft"
import { useReopenOnRestart } from "./use-reopen-on-restart"
import { useThreadActivity } from "./use-thread-activity"

/** Ce que l'écran qui ouvre le fil sait du run : le fil ne connaît ni la carte ni l'audit d'où il part. */
export interface OpenDevRun {
  runId: string
  /** Type et référence, « Implémentation · C-22 » : titre de la fenêtre et de la confirmation d'arrêt. */
  name: string
  icon: IconComponent
  /** Phrase entière, « Lancé depuis la carte C-22 · … », et l'écran d'où le run a été lancé. */
  origin: { label: string; href: Route }
  /** Liens sortants sous l'origine : la spec, la pull request. */
  links: readonly { icon: IconComponent; label: string; url: string }[]
  stopTexts: RunStopTexts
  /** Lignes d'état du run : elles disent d'où il se relance. */
  statusTexts: ThreadStatusTexts
}

interface Props {
  run: OpenDevRun
  /** Remonte ce fil : son run est reparti après un échec ou un arrêt. */
  onRestart: (runId: string) => void
  onClose: () => void
}

export function DevRunThread({ run, onRestart, onClose }: Props) {
  const { runId, name, icon, origin, links, stopTexts, statusTexts } = run
  const {
    unreadable,
    thread,
    times,
    streamFailed,
    status,
    latestRunId,
    awaitingNewRun,
    replayed,
    reload,
  } = useRunChain(runId, statusTexts)

  useRefreshOnRunStatus(thread.status, replayed)
  useReopenOnRestart(runId, thread.status, onRestart)
  const activity = useThreadActivity(thread, streamFailed)
  const promptProps = usePromptDraft()
  const mode = runPromptModeOf({ unreadable, status, thread, awaitingNewRun }, { followUps: false })

  const deliver = (text: string, pieces: readonly SentPiece[]): Promise<Delivery> => {
    switch (mode.kind) {
      case "answer":
        return answerWithText(
          {
            runId: latestRunId,
            question: mode.question,
            text,
            attachmentIds: pieces.map(({ id }) => id),
          },
          DEV_RUN_TOASTS.answered,
          reload,
        )
      // Hors d'une question, la saisie est retenue ou absente : elle n'envoie rien
      case "follow-up":
      case "hold":
      case "none":
        return Promise.resolve({ ok: false })
      default:
        return assertNever(mode)
    }
  }

  return (
    <RunThreadFrame
      title={`Fil du run · ${name}`}
      icon={icon}
      status={status}
      activity={activity}
      workingLabel="Le run travaille…"
      unreadable={unreadable}
      streamFailed={streamFailed}
      stop={{ runId: latestRunId, name, ...stopTexts }}
      footer={
        mode.kind === "none" ? null : (
          <ChatPrompt
            {...promptProps(deliver)}
            placeholder="Répondre au run…"
            hold={mode.kind === "hold" ? "Envoi pendant une question" : undefined}
            requireText
          />
        )
      }
      tasks={thread.tasks}
      times={times}
      working={thread.status === "running"}
      onClose={onClose}
    >
      <MessageScrollerItem>
        <PageMarker>
          <RecordLink href={origin.href}>{origin.label}</RecordLink>
        </PageMarker>
      </MessageScrollerItem>
      {links.map(({ icon, label, url }) => (
        <MessageScrollerItem key={url}>
          <IconMarker icon={icon}>
            <ExternalUrl url={url}>{label}</ExternalUrl>
          </IconMarker>
        </MessageScrollerItem>
      ))}
      <ThreadItems
        items={thread.items}
        pending={thread.pending}
        runId={latestRunId}
        proposalIcon={icon}
        onConflict={reload}
        toasts={DEV_RUN_TOASTS}
      />
    </RunThreadFrame>
  )
}
