"use client"

import { useCallback } from "react"
import type { Route } from "next"

import { ExternalUrl } from "@/components/features/admin/display/ExternalUrl"
import { RecordLink } from "@/components/features/admin/display/record-links"
import { MessageScrollerItem } from "@/components/ui/message-scroller"
import type { MessageItem, ThreadEntry, ThreadStatusTexts } from "@/lib/agent-jobs/thread"
import { reduceDevThread } from "@/lib/dev/run-thread"
import type { IconComponent } from "@/lib/icons"

import { AnswerPrompt } from "./AnswerPrompt"
import { IconMarker, PageMarker } from "./PageMarker"
import { RunThreadFrame, type RunStopTexts } from "./RunThreadFrame"
import { DEV_RUN_TOASTS } from "./ThreadContentItem"
import { ThreadItems } from "./ThreadItems"
import { useRefreshOnRunStatus, useRunChain } from "./use-job-chain"
import { useReopenOnRestart } from "./use-reopen-on-restart"
import { useThreadActivity } from "./use-thread-activity"

// La card « Avancement » et la demande en attente se détachent du bloc sous-agents, message et images
const STANDALONE_KINDS = [
  "tasks",
  "proposal",
  "questionnaire",
  "approval",
] as const satisfies readonly MessageItem["kind"][]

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
  const reduce = useCallback(
    (entries: readonly ThreadEntry[], context: { quotaResetsAt: Date | null }) =>
      reduceDevThread(entries, { ...context, statusTexts }),
    [statusTexts],
  )
  const { unreadable, thread, streamFailed, status, latestRunId, replayed, reload } = useRunChain(
    runId,
    reduce,
  )

  useRefreshOnRunStatus(thread.status, replayed)
  useReopenOnRestart(runId, thread.status, onRestart)
  const activity = useThreadActivity(thread, streamFailed)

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
      // Un questionnaire et un accord se répondent par leur carte, saisie fermée
      footer={
        thread.pending.kind === "question" ? (
          <AnswerPrompt
            placeholder="Répondre au run…"
            runId={latestRunId}
            question={thread.pending.question}
            done={DEV_RUN_TOASTS.answered}
            onConflict={reload}
          />
        ) : null
      }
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
        standaloneKinds={STANDALONE_KINDS}
      />
    </RunThreadFrame>
  )
}
