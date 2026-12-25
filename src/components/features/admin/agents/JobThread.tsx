"use client"

import { MessageScrollerItem } from "@/components/ui/message-scroller"
import type { CrmJob } from "@/generated/prisma/client"
import { JOB_LABELS, JOB_STOP_TEXTS, launchedFromText, withTarget } from "@/lib/agent-jobs/jobs"
import { runPromptModeOf } from "@/lib/agent-jobs/prompt-mode"
import { followUpJobRun } from "@/server/actions/agent-jobs"

import { ChatPrompt } from "./ChatPrompt"
import { JOB_ICONS } from "./job-icons"
import { PageMarker } from "./PageMarker"
import { RunThreadFrame } from "./RunThreadFrame"
import { sendFollowUp, threadDeliveryOf } from "./thread-delivery"
import { JOB_TOASTS } from "./ThreadContentItem"
import { ThreadItems } from "./ThreadItems"
import { useJobChain, useRefreshOnRunStatus } from "./use-job-chain"
import { usePromptDraft, type Delivery } from "./use-prompt-draft"
import { useThreadActivity } from "./use-thread-activity"

interface Props {
  runId: string
  from: string
  target: string | null
  job: CrmJob
  onClose: () => void
}

export function JobThread({ runId, from, target, job, onClose }: Props) {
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
    follow,
  } = useJobChain(runId)

  useRefreshOnRunStatus(thread.status, replayed)
  const activity = useThreadActivity(thread, streamFailed)
  const promptProps = usePromptDraft()
  const mode = runPromptModeOf({ unreadable, status, thread, awaitingNewRun }, { followUps: true })

  const askFollowUp = async (text: string, attachmentIds: string[]): Promise<Delivery> => {
    const result = await sendFollowUp({
      runId: latestRunId,
      text,
      attachmentIds,
      send: (idempotencyKey) => followUpJobRun(latestRunId, text, idempotencyKey, attachmentIds),
      done: { title: "Suite demandée", description: "Un nouveau run reprend la session du job." },
      onConflict: reload,
    })
    if (result.ok) follow(result.value.runId)
    return result
  }

  const deliver = threadDeliveryOf({
    mode,
    runId: latestRunId,
    answered: JOB_TOASTS.answered,
    onConflict: reload,
    followUp: askFollowUp,
  })

  const JobIcon = JOB_ICONS[job]

  return (
    <RunThreadFrame
      title={`Fil du job · ${JOB_LABELS[job]}`}
      icon={JobIcon}
      status={status}
      activity={activity}
      workingLabel="Le job travaille…"
      unreadable={unreadable}
      streamFailed={streamFailed}
      stop={{ runId: latestRunId, name: withTarget(JOB_LABELS[job], target), ...JOB_STOP_TEXTS }}
      footer={
        mode.kind === "none" ? null : (
          <ChatPrompt
            {...promptProps(deliver)}
            placeholder={
              mode.kind === "follow-up" ? "Demander une suite au job…" : "Répondre au job…"
            }
            hold={mode.kind === "hold" ? "Envoi à la prochaine question" : undefined}
            requireText
          />
        )
      }
      tasks={thread.tasks}
      times={times}
      working={thread.status === "running"}
      onClose={onClose}
    >
      {/* Ce marqueur existe dès le montage : la position d'ouverture (« end ») s'applique sur ce seul item,
          avant le rejeu du fil. */}
      <MessageScrollerItem>
        <PageMarker>{launchedFromText(from, target)}</PageMarker>
      </MessageScrollerItem>
      <ThreadItems
        items={thread.items}
        pending={thread.pending}
        runId={latestRunId}
        proposalIcon={JobIcon}
        onConflict={reload}
      />
    </RunThreadFrame>
  )
}
