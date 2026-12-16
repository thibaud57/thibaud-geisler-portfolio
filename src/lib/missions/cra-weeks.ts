import { dateColumnIsoDay, DAY_MS, formatDateOnly, isoDayToDate } from "@/lib/date-time"
import { headingWeekOf, isoWeekOf } from "@/lib/missions/activity-report-content"
import { dayInPeriod, phasesSpan, type PhasePeriod } from "@/lib/missions/phases"

// Dates en UTC, comme les colonnes `@db.Date`.
export interface CraWeek {
  readonly monday: Date
  readonly friday: Date
  readonly isoWeek: number
  readonly current: boolean
}

interface ReportInput {
  readonly month: Date
  readonly sentAt: Date | null
  readonly content: string | null
}

const WEEK_MS = 7 * DAY_MS

const mondayOf = (day: Date): Date => new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS)

const monthKey = (day: Date): string => dateColumnIsoDay(day).slice(0, 7)

const hasWeekHeading = (content: string | null, isoWeek: number): boolean =>
  content?.split("\n").some((line) => headingWeekOf(line) === isoWeek) ?? false

// Une part est le morceau d'une semaine dans un mois : elle compte si elle a un jour ouvré couvert par une phase.
function weekToWrite(
  monday: Date,
  phases: readonly PhasePeriod[],
  reports: readonly ReportInput[],
  currentMonday: Date,
): CraWeek | null {
  const days = Array.from({ length: 5 }, (_, index) => new Date(monday.getTime() + index * DAY_MS))
  const coveredDays = days.filter((day) => phases.some((phase) => dayInPeriod(day, phase)))
  if (coveredDays.length === 0) return null

  const isoWeek = isoWeekOf(monday)
  const current = monday.getTime() === currentMonday.getTime()
  const parts = [...new Set(coveredDays.map(monthKey))].map((key) =>
    reports.find((report) => monthKey(report.month) === key),
  )
  const sent = (report: ReportInput | undefined): boolean => report?.sentAt != null
  const written = (report: ReportInput | undefined): boolean =>
    sent(report) || hasWeekHeading(report?.content ?? null, isoWeek)

  // La semaine en cours reste proposée tant qu'une part n'est pas dans un CRA envoyé : son titre ne dit pas que ses jours sont complets.
  return parts.every(current ? sent : written)
    ? null
    : { monday, friday: new Date(monday.getTime() + 4 * DAY_MS), isoWeek, current }
}

export function craWeeksToWrite(input: {
  readonly phases: readonly PhasePeriod[]
  readonly reports: readonly ReportInput[]
  readonly today: Date
}): CraWeek[] {
  const { phases, reports, today } = input
  const span = phasesSpan(phases)
  if (span === null) return []

  const firstMonday = mondayOf(span.startDate)
  const currentMonday = mondayOf(today)
  // Un jour avant la première phase donne une longueur négative, qu'`Array.from` ramène à zéro.
  const count = Math.floor((currentMonday.getTime() - firstMonday.getTime()) / WEEK_MS) + 1

  return Array.from(
    { length: count },
    (_, index) => new Date(firstMonday.getTime() + index * WEEK_MS),
  )
    .flatMap((monday) => weekToWrite(monday, phases, reports, currentMonday) ?? [])
    .toReversed()
}

export function craWeekLabel(week: CraWeek): { label: string; meta: string } {
  const shortDay = (day: Date): string => formatDateOnly(day).slice(0, 5)
  return {
    label: week.current ? "Cette semaine" : `Semaine ${week.isoWeek}`,
    meta: `${shortDay(week.monday)} → ${shortDay(week.friday)}`,
  }
}

export function isMondayIso(isoDay: string): boolean {
  return isoDayToDate(isoDay).getUTCDay() === 1
}
