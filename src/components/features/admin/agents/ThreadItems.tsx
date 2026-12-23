"use client"

import { useMemo } from "react"
import { toast } from "sonner"

import { Message, MessageContent } from "@/components/ui/message"
import { MessageScrollerItem } from "@/components/ui/message-scroller"
import {
  pendingIndexOf,
  type MessageItem,
  type PendingInput,
  type ThreadItem,
} from "@/lib/agent-jobs/thread"
import { contentKeyOf, segmentsOf } from "@/lib/agent-jobs/thread-segments"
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

/** Réponse libre à la question que le run attend. */
export const answerWithText = async (
  { runId, question, text }: { runId: string; question: string; text: string },
  done: ToastText,
  onConflict: () => void,
): Promise<boolean> =>
  reportResult(await answerJobRun(runId, { [question]: { kind: "text", text } }), done, onConflict)

interface Props {
  items: readonly ThreadItem[]
  pending: PendingInput
  /** Run qui reçoit les réponses aux questions et aux accords. */
  runId: string
  proposalIcon: IconComponent
  onConflict: () => void
  /** Textes des toasts qui nomment l'agent : ceux du fil d'un job par défaut. */
  toasts?: ThreadToasts
  /** Rang, parmi les textes du tour, du premier texte de ces éléments. */
  firstTextRank?: number
  /** Genres dont chaque élément tient dans son propre message ; d'identité stable. */
  standaloneKinds?: readonly MessageItem["kind"][]
}

/** Éléments d'un fil de run, un `MessageScrollerItem` par marqueur ou par tour de l'agent. */
export function ThreadItems({
  items,
  pending,
  runId,
  proposalIcon,
  onConflict,
  toasts = JOB_TOASTS,
  firstTextRank = 0,
  standaloneKinds,
}: Props) {
  const segments = useMemo(() => segmentsOf(items, standaloneKinds), [items, standaloneKinds])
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
            {segment.entries.map(({ item, index }, position) => (
              <ThreadContentItem
                key={contentKeyOf(segment.entries, position, item, firstTextRank)}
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
