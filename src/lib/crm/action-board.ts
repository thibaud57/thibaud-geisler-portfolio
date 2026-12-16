import type { ActionStatus } from "@/generated/prisma/client"

import { byOccurredAtAsc } from "./action-views"
import { isWithinCalendarDays } from "@/lib/date-time"
import { ACTION_STATUSES } from "@/lib/schemas/prospecting-action"

export const BOARD_STATUSES = ACTION_STATUSES

export const BOARD_PERIOD_VALUES = ["7", "30", "all"] as const

export type BoardPeriod = (typeof BOARD_PERIOD_VALUES)[number]

export const BOARD_PERIOD_LABELS: Record<BoardPeriod, string> = {
  all: "Toute la période",
  "7": "7 jours",
  "30": "30 jours",
}

export interface BoardRow {
  id: string
  status: ActionStatus
  occurredAt: Date
  createdAt: Date
}

export function boardColumns<T extends BoardRow>(actions: readonly T[]): Record<ActionStatus, T[]> {
  const sorted = [...actions].sort((a, b) => byOccurredAtAsc(b, a))
  const column = (status: ActionStatus) => sorted.filter((action) => action.status === status)
  // Clés dans l'ordre de BOARD_STATUSES : le Kanban lit ses colonnes par Object.keys.
  return {
    A_FAIRE: column("A_FAIRE"),
    FAIT: column("FAIT"),
    REPONDU: column("REPONDU"),
    CONVERTI: column("CONVERTI"),
    REFUSE: column("REFUSE"),
    IGNORE: column("IGNORE"),
  }
}

// Autour d'aujourd'hui, passé ou à venir : une action À faire est planifiée dans le futur.
export function actionsInPeriod<T extends { occurredAt: Date }>(
  actions: readonly T[],
  period: BoardPeriod,
  now: number,
): readonly T[] {
  if (period === "all") return actions
  const today = new Date(now)
  return actions.filter((action) => isWithinCalendarDays(today, action.occurredAt, Number(period)))
}
