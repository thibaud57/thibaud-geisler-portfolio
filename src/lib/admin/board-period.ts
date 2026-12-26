import { isWithinCalendarDays } from "@/lib/date-time"

export const BOARD_PERIOD_VALUES = ["7", "30", "all"] as const

export type BoardPeriod = (typeof BOARD_PERIOD_VALUES)[number]

export const BOARD_PERIOD_LABELS: Record<BoardPeriod, string> = {
  all: "Toute la période",
  "7": "7 jours",
  "30": "30 jours",
}

export function isWithinBoardPeriod(date: Date, period: BoardPeriod, now: Date): boolean {
  return period === "all" || isWithinCalendarDays(now, date, Number(period))
}
