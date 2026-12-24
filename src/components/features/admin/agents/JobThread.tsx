"use client"

import { MessageScrollerItem } from "@/components/ui/message-scroller"
import type { CrmJob } from "@/generated/prisma/client"
import { followUpScope } from "@/lib/agent-jobs/follow-up-scope"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { JOB_LABELS, JOB_STOP_TEXTS, launchedFromText, withTarget } from "@/lib/agent-jobs/jobs"
import { runPromptModeOf } from "@/lib/agent-jobs/prompt-mode"
import { assertNever } from "@/lib/assert-never"
import { followUpJobRun } from "@/server/actions/agent-jobs"

import { ChatPrompt } from "./ChatPrompt"
import { JOB_ICONS } from "./job-icons"
import { PageMarker } from "./PageMarker"
import { RunThreadFrame } from "./RunThreadFrame"
import { JOB_TOASTS } from "./ThreadContentItem"
import { answerWithText, reportResult, ThreadItems } from "./ThreadItems"
import { useJobChain, useRefreshOnRunStatus } from "./use-job-chain"
import { usePromptDraft, type Delivery, type SentPiece } from "./use-prompt-draft"
import { useThreadActivity } from "./use-thread-activity"

// Une suite dont le délai est dépassé a pu créer son run chez agent-os : renvoyer le même texte et les mêmes
// pièces au même run rejoue la même clé (agent-os rend le run, le serveur l'enregistre) au lieu d'en créer un second.
const followUpKeys = createIdempotencyKeys()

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
    const scope = followUpScope(latestRunId, text, attachmentIds)
    const result = await followUpJobRun(
      latestRunId,
      text,
      followUpKeys.keyFor(scope),
      attachmentIds,
    )
    if (result.ok) followUpKeys.forget(scope)
    reportResult(
      result,
      { title: "Suite demandée", description: "Un nouveau run reprend la session du job." },
      reload,
    )
    if (result.ok) follow(result.value.runId)
    return result
  }

  const deliver = (text: string, pieces: readonly SentPiece[]): Promise<Delivery> => {
    const attachmentIds = pieces.map(({ id }) => id)
    switch (mode.kind) {
      case "answer":
        return answerWithText(
          { runId: latestRunId, question: mode.question, text, attachmentIds },
          JOB_TOASTS.answered,
          reload,
        )
      case "follow-up":
        return askFollowUp(text, attachmentIds)
      // La saisie est retenue ou absente : elle n'envoie rien
      case "hold":
      case "none":
        return Promise.resolve({ ok: false })
      default:
        return assertNever(mode)
    }
  }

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
