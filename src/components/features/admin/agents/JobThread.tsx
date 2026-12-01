"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { ArrowDownIcon, OctagonX } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { RunStatus } from "@/generated/agent-os"
import type { CrmJob } from "@/generated/prisma/client"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { JOB_LABELS, launchedFromText, withTarget } from "@/lib/agent-jobs/jobs"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { answerJobRun, followUpJobRun } from "@/server/actions/agent-jobs"

import { ChatPrompt } from "./ChatPrompt"
import { FloatingPanel } from "./FloatingPanel"
import { JOB_ICONS } from "./job-icons"
import { PageMarker } from "./PageMarker"
import { RunStatusBadge } from "./RunStatusBadge"
import { StopRunDialog } from "./StopRunDialog"
import { JOB_TOASTS } from "./ThreadContentItem"
import { StreamLostMarker, ThreadErrorMarker } from "./ThreadErrorMarker"
import { reportResult, ThreadItems } from "./ThreadItems"
import { useJobChain } from "./use-job-chain"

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

/** Fil d'un job : la chaîne de ses runs rejouée puis suivie en direct, avec de quoi répondre au job quand il attend. */
export function JobThread({ runId, from, target, job, onClose }: Props) {
  const router = useRouter()
  const [stopOpen, setStopOpen] = useState(false)
  const refreshedStatus = useRef<RunStatus | null>(null)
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

  // La liste et la fiche suivent le run : une actualisation par nouvel état, une fois le rejeu arrivé à l'état
  // lu avec la chaîne (il repasse sinon par chaque ancien état du run, que la liste reflète déjà).
  useEffect(() => {
    if (thread.status === null) return
    if (refreshedStatus.current === null) {
      if (replayed) refreshedStatus.current = thread.status
      return
    }
    if (thread.status === refreshedStatus.current) return
    refreshedStatus.current = thread.status
    router.refresh()
  }, [thread.status, replayed, router])

  const name = withTarget(JOB_LABELS[job], target)
  const stopTarget = useMemo(
    () => (stopOpen ? { runId: latestRunId, name } : null),
    [stopOpen, latestRunId, name],
  )

  const answerWithText = (pendingQuestion: string) => async (text: string) =>
    reportResult(
      await answerJobRun(latestRunId, { [pendingQuestion]: { kind: "text", text } }),
      JOB_TOASTS.answered,
      reload,
    )

  const askFollowUp = async (text: string): Promise<boolean> => {
    const scope = followUpScope(latestRunId, text)
    const result = await followUpJobRun(latestRunId, text, followUpKeys.keyFor(scope))
    if (result.ok) followUpKeys.forget(scope)
    const sent = reportResult(
      result,
      { title: "Suite demandée", description: "Un nouveau run reprend la session du job." },
      reload,
    )
    // Le fil suit le nouveau run, sous son marqueur « Suite demandée »
    if (result.ok) follow(result.value.runId)
    return sent
  }

  const footer = ((): ReactNode => {
    switch (thread.pending.kind) {
      case "question":
        return (
          <ChatPrompt
            placeholder="Répondre au job…"
            attachments={null}
            onSend={answerWithText(thread.pending.question)}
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

  const headerActions = (
    <span className="inline-flex items-center gap-2">
      {status === null ? null : <RunStatusBadge status={status} />}
      {status !== null && isActiveRunStatus(status) ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Arrêter le run"
              onClick={() => {
                setStopOpen(true)
              }}
            >
              <OctagonX />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Arrêter le run</TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  )

  const JobIcon = JOB_ICONS[job]

  return (
    <>
      <FloatingPanel
        title={`Fil du job · ${JOB_LABELS[job]}`}
        icon={<JobIcon />}
        actions={headerActions}
        footer={footer}
        onClose={onClose}
      >
        {/* `autoScroll` : sans lui le primitif ne suit jamais le bas. Le marqueur « Lancé depuis » existe dès le
            montage, la position d'ouverture (« end ») s'applique donc sur ce seul item, avant le rejeu du fil. */}
        <MessageScrollerProvider autoScroll>
          <MessageScroller>
            <MessageScrollerViewport>
              <MessageScrollerContent className="gap-4 p-3">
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
                {unreadable === null ? null : (
                  <MessageScrollerItem>
                    <ThreadErrorMarker>{unreadable}</ThreadErrorMarker>
                  </MessageScrollerItem>
                )}
                {streamFailed ? (
                  <MessageScrollerItem>
                    <StreamLostMarker />
                  </MessageScrollerItem>
                ) : null}
              </MessageScrollerContent>
            </MessageScrollerViewport>
            <MessageScrollerButton>
              <ArrowDownIcon />
              <span className="sr-only">Aller à la fin</span>
            </MessageScrollerButton>
          </MessageScroller>
        </MessageScrollerProvider>
      </FloatingPanel>
      <StopRunDialog
        target={stopTarget}
        onClose={() => {
          setStopOpen(false)
        }}
      />
    </>
  )
}
