"use client"

import type { ReactNode } from "react"

import { MessageScrollerItem } from "@/components/ui/message-scroller"
import type { CrmJob } from "@/generated/prisma/client"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { JOB_LABELS, JOB_STOP_TEXTS, launchedFromText, withTarget } from "@/lib/agent-jobs/jobs"
import { assertNever } from "@/lib/assert-never"
import { followUpJobRun } from "@/server/actions/agent-jobs"

import { AnswerPrompt } from "./AnswerPrompt"
import { ChatPrompt } from "./ChatPrompt"
import { JOB_ICONS } from "./job-icons"
import { PageMarker } from "./PageMarker"
import { RunThreadFrame } from "./RunThreadFrame"
import { JOB_TOASTS } from "./ThreadContentItem"
import { reportResult, ThreadItems } from "./ThreadItems"
import { useJobChain, useRefreshOnRunStatus } from "./use-job-chain"
import { useThreadActivity } from "./use-thread-activity"

// Une suite dont le délai est dépassé a pu créer son run chez agent-os : renvoyer le même texte au même run
// rejoue la même clé (agent-os rend le run, le serveur l'enregistre) au lieu d'en créer un second.
const followUpKeys = createIdempotencyKeys()
const followUpScope = (runId: string, text: string): string => JSON.stringify([runId, text])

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

  const askFollowUp = async (text: string): Promise<boolean> => {
    const scope = followUpScope(latestRunId, text)
    const result = await followUpJobRun(latestRunId, text, followUpKeys.keyFor(scope))
    if (result.ok) followUpKeys.forget(scope)
    const sent = reportResult(
      result,
      { title: "Suite demandée", description: "Un nouveau run reprend la session du job." },
      reload,
    )
    if (result.ok) follow(result.value.runId)
    return sent
  }

  const footer = ((): ReactNode => {
    switch (thread.pending.kind) {
      case "question":
        return (
          <AnswerPrompt
            placeholder="Répondre au job…"
            runId={latestRunId}
            question={thread.pending.question}
            done={JOB_TOASTS.answered}
            onConflict={reload}
          />
        )
      case "follow-up":
        return (
          <ChatPrompt
            placeholder="Demander une suite au job…"
            attachments={null}
            disabled={awaitingNewRun}
            onSend={askFollowUp}
          />
        )
      // Un questionnaire et un accord se répondent par leur carte, saisie fermée
      case "questionnaire":
      case "approval":
      case "none":
        return null
      default:
        return assertNever(thread.pending)
    }
  })()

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
      footer={footer}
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
