"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { ArrowDownIcon, CircleX, MapPin, OctagonX } from "lucide-react"
import { toast } from "sonner"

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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { RunStatus } from "@/generated/agent-os"
import type { CrmJob } from "@/generated/prisma/client"
import { createIdempotencyKeys } from "@/lib/agent-jobs/idempotency-keys"
import { JOB_LABELS, launchedFromText, withTarget } from "@/lib/agent-jobs/jobs"
import {
  isMarkerItem,
  type MarkerItem,
  type MessageItem,
  type Thread,
  type ThreadItem,
} from "@/lib/agent-jobs/thread"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import { answerJobRun, decideJobRun, followUpJobRun } from "@/server/actions/agent-jobs"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import { ChatPrompt } from "./ChatPrompt"
import { FloatingPanel } from "./FloatingPanel"
import { JOB_ICONS } from "./job-icons"
import { RunStatusBadge } from "./RunStatusBadge"
import { StopRunDialog } from "./StopRunDialog"
import {
  ANSWER_SENT,
  ThreadContentItem,
  type ThreadActions,
  type ToastText,
} from "./ThreadContentItem"
import { ThreadMarker } from "./ThreadMarker"
import { useJobChain } from "./use-job-chain"

// Une suite dont le délai est dépassé a pu créer son run chez agent-os : renvoyer le même texte au même run
// rejoue la même clé (agent-os rend le run, le serveur l'enregistre) au lieu d'en créer un second.
const followUpKeys = createIdempotencyKeys()
const followUpScope = (runId: string, text: string): string => JSON.stringify([runId, text])

// Les tours de l'agent se regroupent entre deux marqueurs : un seul `Message` pour ses étapes, son texte et ses cartes
type Segment =
  | { kind: "marker"; key: number; item: MarkerItem }
  | {
      kind: "message"
      key: number
      entries: readonly { item: MessageItem; index: number }[]
    }

const segmentsOf = (items: readonly ThreadItem[]): readonly Segment[] =>
  items.reduce<readonly Segment[]>((segments, item, index) => {
    if (isMarkerItem(item)) return [...segments, { kind: "marker", key: index, item }]

    const last = segments.at(-1)
    return last?.kind === "message"
      ? [...segments.slice(0, -1), { ...last, entries: [...last.entries, { item, index }] }]
      : [...segments, { kind: "message", key: index, entries: [{ item, index }] }]
  }, [])

// La dernière question ou le dernier accord est celui que le run attend : les cartes d'avant ne reçoivent plus de réponse
const pendingIndexOf = ({ items, pending }: Thread): number => {
  switch (pending.kind) {
    case "question":
    case "questionnaire":
    case "approval":
      return items.findLastIndex(
        (item) =>
          item.kind === "proposal" || item.kind === "questionnaire" || item.kind === "approval",
      )
    case "none":
    case "follow-up":
      return -1
    default:
      return assertNever(pending)
  }
}

function ErrorMarker({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <Marker>
      <MarkerIcon className="text-destructive">
        <CircleX />
      </MarkerIcon>
      <MarkerContent>{children}</MarkerContent>
      {action}
    </Marker>
  )
}

const reportResult = (
  result: JobActionResult<unknown>,
  done: ToastText,
  onConflict: () => void,
): boolean => {
  if (!result.ok) {
    toast.error(result.message)
    // Le run a avancé : la carte ne doit plus offrir de bouton sur un état périmé
    if (result.conflict) onConflict()
    return false
  }
  toast.success(done.title, { description: done.description })
  return true
}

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
  const segments = useMemo(() => segmentsOf(thread.items), [thread.items])

  const actions: ThreadActions = {
    answer: async (answers, done) =>
      reportResult(await answerJobRun(latestRunId, answers), done, reload),
    decide: async (approvalId, decision, done) =>
      reportResult(await decideJobRun(latestRunId, approvalId, decision), done, reload),
  }

  const answerWithText = (pendingQuestion: string) => (text: string) =>
    actions.answer({ [pendingQuestion]: { kind: "text", text } }, ANSWER_SENT)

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
            attach={false}
            onSend={answerWithText(thread.pending.question)}
          />
        )
      case "follow-up":
        return (
          <ChatPrompt
            placeholder="Demander une suite au job…"
            attach={false}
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
  const pendingIndex = pendingIndexOf(thread)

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
                  <Marker>
                    <MarkerIcon>
                      <MapPin />
                    </MarkerIcon>
                    <MarkerContent>{launchedFromText(from, target)}</MarkerContent>
                  </Marker>
                </MessageScrollerItem>
                {segments.map((segment) => (
                  <MessageScrollerItem key={segment.key}>
                    {segment.kind === "marker" ? (
                      <ThreadMarker item={segment.item} />
                    ) : (
                      <Message>
                        <MessageContent>
                          {segment.entries.map(({ item, index }) => (
                            <ThreadContentItem
                              key={index}
                              item={item}
                              job={job}
                              pending={index === pendingIndex}
                              actions={actions}
                            />
                          ))}
                        </MessageContent>
                      </Message>
                    )}
                  </MessageScrollerItem>
                ))}
                {unreadable === null ? null : (
                  <MessageScrollerItem>
                    <ErrorMarker>{unreadable}</ErrorMarker>
                  </MessageScrollerItem>
                )}
                {streamFailed ? (
                  <MessageScrollerItem>
                    <ErrorMarker
                      action={
                        <Button
                          size="xs"
                          variant="outline"
                          className="ml-auto"
                          onClick={() => {
                            window.location.reload()
                          }}
                        >
                          Recharger la page
                        </Button>
                      }
                    >
                      Le fil ne répond plus
                    </ErrorMarker>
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
