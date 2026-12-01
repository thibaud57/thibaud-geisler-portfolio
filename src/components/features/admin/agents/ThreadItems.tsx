"use client"

import { useMemo } from "react"
import { toast } from "sonner"

import { Message, MessageContent } from "@/components/ui/message"
import { MessageScrollerItem } from "@/components/ui/message-scroller"
import {
  isMarkerItem,
  type MarkerItem,
  type MessageItem,
  type PendingInput,
  type ThreadItem,
} from "@/lib/agent-jobs/thread"
import { assertNever } from "@/lib/assert-never"
import type { IconComponent } from "@/lib/icons"
import { answerJobRun, decideJobRun } from "@/server/actions/agent-jobs"
import type { JobActionResult } from "@/server/actions/agent-jobs.types"

import {
  JOB_TOASTS,
  ThreadContentItem,
  type ThreadActions,
  type ThreadToasts,
  type ToastText,
} from "./ThreadContentItem"
import { ThreadMarker } from "./ThreadMarker"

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
const pendingIndexOf = (items: readonly ThreadItem[], pending: PendingInput): number => {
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

export const reportResult = (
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
  items: readonly ThreadItem[]
  pending: PendingInput
  /** Run qui reçoit les réponses aux questions et aux accords. */
  runId: string
  proposalIcon: IconComponent
  onConflict: () => void
  /** Textes des toasts qui nomment l'agent : ceux du fil d'un job par défaut. */
  toasts?: ThreadToasts
}

/** Éléments d'un fil de run, un `MessageScrollerItem` par marqueur ou par tour de l'agent. */
export function ThreadItems({
  items,
  pending,
  runId,
  proposalIcon,
  onConflict,
  toasts = JOB_TOASTS,
}: Props) {
  const segments = useMemo(() => segmentsOf(items), [items])
  const pendingIndex = pendingIndexOf(items, pending)

  const actions: ThreadActions = {
    answer: async (answers, done) =>
      reportResult(await answerJobRun(runId, answers), done, onConflict),
    decide: async (approvalId, decision, done) =>
      reportResult(await decideJobRun(runId, approvalId, decision), done, onConflict),
  }

  return segments.map((segment) => (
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
                proposalIcon={proposalIcon}
                pending={index === pendingIndex}
                actions={actions}
                toasts={toasts}
              />
            ))}
          </MessageContent>
        </Message>
      )}
    </MessageScrollerItem>
  ))
}
