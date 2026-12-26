"use client"

import { memo, useMemo } from "react"

import { Message, MessageContent } from "@/components/ui/message"
import { MessageScrollerItem } from "@/components/ui/message-scroller"
import { pendingIndexOf, type PendingInput, type ThreadItem } from "@/lib/agent-jobs/thread"
import { contentKeyOf, segmentsOf, type ThreadSegment } from "@/lib/agent-jobs/thread-segments"
import { recordRefsOf } from "@/lib/agent-jobs/thread-steps"
import { assertNever } from "@/lib/assert-never"
import type { IconComponent } from "@/lib/icons"
import { answerJobRun, decideJobRun } from "@/server/actions/agent-jobs"

import { OwnerTurn } from "./OwnerTurn"
import { RecordLabelsContext } from "./StepGroup"
import {
  JOB_TOASTS,
  ThreadContentItem,
  type ThreadActions,
  type ThreadToasts,
} from "./ThreadContentItem"
import { reportResult } from "./thread-delivery"
import { ThreadMarker } from "./ThreadMarker"
import { useRecordLabels } from "./use-record-labels"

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
}

/** Mémoïsé, la fenêtre se rendant à chaque frappe de la saisie : ses props gardent leur identité. */
export const ThreadItems = memo(function ThreadItems({
  items,
  pending,
  runId,
  proposalIcon,
  onConflict,
  toasts = JOB_TOASTS,
  firstTextRank = 0,
}: Props) {
  const segments = useMemo(() => segmentsOf(items), [items])
  const pendingIndex = pendingIndexOf(items, pending)
  // Un seul cache et des requêtes par lots pour toutes les étapes du fil
  const recordLabelOf = useRecordLabels(recordRefsOf(items))

  const actions: ThreadActions = {
    answer: async (answers, done) =>
      reportResult(await answerJobRun(runId, answers), done, onConflict),
    decide: async (approvalId, decision, done) =>
      reportResult(await decideJobRun(runId, approvalId, decision), done, onConflict),
  }

  const viewOf = (segment: ThreadSegment) => {
    switch (segment.kind) {
      case "marker":
        return <ThreadMarker item={segment.item} />
      case "owner":
        return (
          <OwnerTurn
            text={segment.item.text}
            attachments={segment.item.attachments}
            runId={segment.item.runId}
          />
        )
      case "message":
        return (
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
        )
      default:
        return assertNever(segment)
    }
  }

  return (
    <RecordLabelsContext value={recordLabelOf}>
      {segments.map((segment) => (
        <MessageScrollerItem key={segment.key}>{viewOf(segment)}</MessageScrollerItem>
      ))}
    </RecordLabelsContext>
  )
})
