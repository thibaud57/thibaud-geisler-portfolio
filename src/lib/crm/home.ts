import type { CalendarEvent } from "@/components/reui/event-calendar/event-calendar-types"
import type { ActionStatus, InterviewStatus } from "@/generated/prisma/client"
import { interviewsForView } from "@/lib/crm/interview-views"
import { DAY_MS, isoDayToDate, zonedDayStartOf, zonedIsoDay } from "@/lib/date-time"

const INTERVIEW_DURATION_MS = 60 * 60 * 1000

export function todayActionsOf<T extends { status: ActionStatus; occurredAt: Date }>(
  actions: readonly T[],
  now: Date,
): T[] {
  const tomorrow = zonedDayStartOf(now, 1)
  return actions
    .filter((action) => action.status === "A_FAIRE" && action.occurredAt < tomorrow)
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())
}

// Jours de calendrier à Paris : une action d'hier soir est en retard dès minuit, quelle que soit l'heure.
export function overdueDays(occurredAt: Date, now: Date): number {
  const late =
    isoDayToDate(zonedIsoDay(now)).getTime() - isoDayToDate(zonedIsoDay(occurredAt)).getTime()
  return Math.max(0, Math.round(late / DAY_MS))
}

export function dueLabel(days: number): string {
  return days === 0 ? "Aujourd'hui" : `En retard de ${days} j`
}

interface CalendarInterviewRow {
  id: string
  status: InterviewStatus
  scheduledAt: Date
  opportunity: { title: string }
}

export function interviewEvents(
  interviews: readonly CalendarInterviewRow[],
): CalendarEvent<{ kind: "interview"; id: string }>[] {
  return interviewsForView(interviews, "a-venir").map((interview) => ({
    id: interview.id,
    title: `Entretien · ${interview.opportunity.title}`,
    start: interview.scheduledAt,
    end: new Date(interview.scheduledAt.getTime() + INTERVIEW_DURATION_MS),
    allDay: false,
    color: "var(--color-primary)",
    data: { kind: "interview", id: interview.id },
  }))
}
