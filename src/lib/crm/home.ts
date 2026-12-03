import type { CalendarEvent } from "@/components/reui/event-calendar/event-calendar-types"
import type { InterviewStatus } from "@/generated/prisma/client"
import { DAY_MS, isoDayToDate, zonedIsoDay } from "@/lib/date-time"

const INTERVIEW_DURATION_MS = 60 * 60 * 1000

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

export function interviewEvents<T extends CalendarInterviewRow>(
  interviews: readonly T[],
): CalendarEvent<T>[] {
  return interviews
    .filter((interview) => interview.status === "PLANIFIE")
    .map((interview) => ({
      id: interview.id,
      title: `Entretien · ${interview.opportunity.title}`,
      start: interview.scheduledAt,
      end: new Date(interview.scheduledAt.getTime() + INTERVIEW_DURATION_MS),
      allDay: false,
      color: "var(--color-primary)",
      draggable: false,
      data: interview,
    }))
}
