"use client"

import { useMemo } from "react"

import { RunStatusBadge } from "@/components/features/admin/agents/RunStatusBadge"
import { BoardCardContent } from "@/components/features/admin/board/BoardCardContent"
import { StatusBoard } from "@/components/features/admin/board/StatusBoard"
import { useStatusMove } from "@/components/features/admin/board/use-status-move"
import { ProgressCircle } from "@/components/features/admin/display/ProgressCircle"
import { devCardRunStatus } from "@/components/features/admin/dev/cards/dev-card-columns"
import type { DevCardStatus } from "@/generated/prisma/client"
import { DEV_CARD_GONE_TOAST } from "@/lib/admin/toasts"
import { glyphStatus } from "@/lib/agent-jobs/active-runs"
import { RUN_STATUS_LABELS } from "@/lib/agent-jobs/run-display"
import {
  DEV_CARD_FIELD_LABELS,
  DEV_CARD_STATUS_ICONS,
  DEV_CARD_STATUS_LABELS,
  DEV_CARD_TYPE_LABELS,
  devBoardColumns,
  devCardRef,
} from "@/lib/dev/dev-cards"
import { progressOf } from "@/lib/dev/run-progress"
import { taskProgressLabel } from "@/lib/missions/workstream-view"
import { WORKSTREAM_PRIORITY_LABELS } from "@/lib/missions/workstreams"
import { setDevCardStatusAction } from "@/server/actions/dev-cards"
import type { DevCardRow } from "@/server/queries/dev-cards"

// Le projet est omis quand le board n'en montre qu'un.
function cardFacts(card: DevCardRow, showProject: boolean): string[] {
  const type = DEV_CARD_TYPE_LABELS[card.type]
  return showProject ? [type, card.project.name] : [type]
}

// Comme le glyphe du journal : rien pour un run terminé.
const shownRunStatus = (card: DevCardRow) => glyphStatus(devCardRunStatus(card))

function sessionProgress({ tasks }: DevCardRow) {
  if (tasks === null) return null
  const progress = progressOf(tasks)
  return { ...progress, label: `Tâches de la session : ${taskProgressLabel(progress)}` }
}

interface Props {
  // À mémoïser par l'appelant : le board se réaligne sur chaque nouveau tableau.
  cards: readonly DevCardRow[]
  onOpen: (card: DevCardRow) => void
  showProject: boolean
  fillHeight?: true
}

export function DevCardsBoard({ cards, onOpen, showProject, fillHeight }: Props) {
  const { resyncKey, handleMove } = useStatusMove({
    move: setDevCardStatusAction,
    errorToasts: { dev_card_not_found: DEV_CARD_GONE_TOAST },
    successToast: (card: DevCardRow, status: DevCardStatus) => ({
      title: "Carte déplacée",
      description: `${DEV_CARD_STATUS_LABELS[card.status]} → ${DEV_CARD_STATUS_LABELS[status]}`,
    }),
  })

  const columns = useMemo(
    () =>
      devBoardColumns(cards).map(({ status, items }) => ({
        status,
        label: DEV_CARD_STATUS_LABELS[status],
        icon: DEV_CARD_STATUS_ICONS[status],
        items,
      })),
    [cards],
  )

  return (
    <StatusBoard
      key={resyncKey}
      columns={columns}
      renderCard={(card) => {
        const runStatus = shownRunStatus(card)
        const progress = sessionProgress(card)
        return (
          <BoardCardContent
            title={card.title}
            priority={card.priority}
            subtitle={cardFacts(card, showProject).join(" · ")}
            footerStart={
              <>
                {devCardRef(card.number)}
                {progress ? (
                  <ProgressCircle
                    value={progress.done}
                    max={progress.total}
                    label={progress.label}
                    size="sm"
                  />
                ) : null}
              </>
            }
            footerEnd={runStatus && <RunStatusBadge status={runStatus} />}
          />
        )
      }}
      // Le nom accessible de la carte reprend ce qu'elle montre.
      cardLabel={(card) => {
        const runStatus = shownRunStatus(card)
        const progress = sessionProgress(card)
        return [
          card.title,
          WORKSTREAM_PRIORITY_LABELS[card.priority],
          ...cardFacts(card, showProject),
          devCardRef(card.number),
          ...(progress ? [progress.label] : []),
          ...(runStatus ? [`${DEV_CARD_FIELD_LABELS.run} : ${RUN_STATUS_LABELS[runStatus]}`] : []),
        ].join(", ")
      }}
      onMove={handleMove}
      onOpen={onOpen}
      fillHeight={fillHeight}
    />
  )
}
