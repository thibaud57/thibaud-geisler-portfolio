"use client"

import { startTransition, useState } from "react"
import { Send } from "lucide-react"
import { toast } from "sonner"

import { StatusBoard } from "@/components/features/admin/board/StatusBoard"
import { EmptyState } from "@/components/features/admin/table/EmptyState"
import { PeriodSelect } from "@/components/features/admin/table/PeriodSelect"
import { TruncateTooltip } from "@/components/features/admin/display/TruncateTooltip"
import { channelBadge } from "@/components/features/admin/prospecting-actions/action-detail"
import { useProspectingActionDetail } from "@/components/features/admin/prospecting-actions/use-prospecting-action-detail"
import type { ActionStatus } from "@/generated/prisma/client"
import {
  BOARD_PERIOD_LABELS,
  BOARD_PERIOD_VALUES,
  BOARD_STATUSES,
  actionsInPeriod,
  boardColumns,
  type BoardPeriod,
} from "@/lib/crm/action-board"
import { formatShortInstantDate } from "@/lib/date-time"
import { personDisplayName } from "@/lib/crm/persons"
import {
  ACTION_CHANNEL_LABELS,
  ACTION_STATUS_ICONS,
  ACTION_STATUS_LABELS,
} from "@/lib/crm/prospecting-actions"
import { changeProspectingActionStatus } from "@/server/actions/prospecting-actions"
import type { PersonOption } from "@/server/queries/persons"
import type { AdminProspectingAction } from "@/server/queries/prospecting-actions"
import { GENERIC_ERROR_TOAST } from "@/lib/admin/toasts"

type BoardValue = Record<ActionStatus, AdminProspectingAction[]>

const COLUMN_ICON_CLASSES: Record<ActionStatus, string> = {
  A_FAIRE: "text-muted-foreground",
  FAIT: "text-info",
  REPONDU: "text-success",
  CONVERTI: "text-primary",
  REFUSE: "text-destructive",
  IGNORE: "text-destructive",
}

function renderActionCard(action: AdminProspectingAction) {
  return (
    <>
      <TruncateTooltip lines={2} className="text-sm font-medium">
        {action.title}
      </TruncateTooltip>
      <span className="flex flex-col gap-0.5 text-xs text-muted-foreground">
        <TruncateTooltip>{personDisplayName(action.person)}</TruncateTooltip>
        <time dateTime={action.occurredAt.toISOString()} className="tabular-nums">
          {formatShortInstantDate(action.occurredAt)}
        </time>
      </span>
      {channelBadge(action, "self-start")}
    </>
  )
}

// Le nom accessible de la carte reprend ce qu'elle montre : titre, personne, date, canal.
function actionCardLabel(action: AdminProspectingAction): string {
  return [
    action.title,
    personDisplayName(action.person),
    formatShortInstantDate(action.occurredAt),
    ACTION_CHANNEL_LABELS[action.channel],
  ].join(", ")
}

interface Props {
  actions: readonly AdminProspectingAction[]
  personOptions: readonly PersonOption[]
}

export function ActionsBoard({ actions, personOptions }: Props) {
  // Instant figé au montage : le filtre Période reste stable pendant la consultation.
  const [now] = useState(() => Date.now())
  const [period, setPeriod] = useState<BoardPeriod>("7")
  const columnsFor = (rows: readonly AdminProspectingAction[], shown: BoardPeriod): BoardValue =>
    boardColumns(actionsInPeriod(rows, shown, now))
  const [syncedActions, setSyncedActions] = useState<readonly AdminProspectingAction[] | null>(
    actions,
  )
  const [columns, setColumns] = useState<BoardValue>(() => columnsFor(actions, period))
  const { openDetail, dialogs } = useProspectingActionDetail({ actions, personOptions })

  // Nouvelle lecture du serveur (revalidation après une écriture) : le tableau s'y réaligne pendant le rendu plutôt que par un effet qui peindrait d'abord l'état périmé.
  if (actions !== syncedActions) {
    setSyncedActions(actions)
    setColumns(columnsFor(actions, period))
  }

  function handlePeriodChange(value: BoardPeriod) {
    setPeriod(value)
    setColumns(columnsFor(actions, value))
  }

  function handleMove(action: AdminProspectingAction, status: ActionStatus) {
    startTransition(async () => {
      // Un rejet (réseau coupé, redéploiement) laisserait la carte dans une colonne que la base ignore : il suit le chemin d'échec.
      const result = await changeProspectingActionStatus(action.id, status).catch(() => null)
      if (!result?.ok) {
        // Réaligné sur la dernière lecture du serveur, pas sur l'instantané du geste : un autre déplacement enregistré entre-temps et la période choisie restent.
        setSyncedActions(null)
        toast.error(result?.errors.status?.[0] ?? GENERIC_ERROR_TOAST)
      }
    })
  }

  if (actions.length === 0) {
    return (
      <EmptyState
        icon={Send}
        title="Aucune action"
        description="Aucune action pour le moment. Créez-en une via le bouton ci-dessus."
      />
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <PeriodSelect
        value={period}
        onChange={handlePeriodChange}
        values={BOARD_PERIOD_VALUES}
        labels={BOARD_PERIOD_LABELS}
      />

      <StatusBoard
        columns={BOARD_STATUSES.map((status) => ({
          status,
          label: ACTION_STATUS_LABELS[status],
          icon: ACTION_STATUS_ICONS[status],
          iconClassName: COLUMN_ICON_CLASSES[status],
          items: columns[status],
        }))}
        renderCard={renderActionCard}
        cardLabel={actionCardLabel}
        onMove={handleMove}
        onOpen={openDetail}
        fillHeight
      />

      {dialogs}
    </div>
  )
}
