import type { Route } from "next"

import type { CalendarEvent } from "@/components/reui/event-calendar/event-calendar-types"
import type { WorkMode } from "@/generated/prisma/client"
import { missionPagePath, missionReportsPath } from "@/lib/admin/routes"
import { toMonthValue } from "@/lib/crm/opportunities"
import { addUtcMonths } from "@/lib/crm/signals"
import { formatMonth, zonedDayStart } from "@/lib/date-time"
import type { MissionPhaseId, OpportunityId } from "@/lib/ids"

import { monthWorkWeeks } from "./activity-report-content"
import type { MissionCompany } from "./missions"
import { coversMonth, monthBounds, phasesSpan, type PhasePeriod } from "./phases"

// `missing` : outils attendus sans relevé déposé, compté par la lecture.
export interface HomeReport {
  readonly month: Date
  readonly sentAt: Date | null
  readonly missing: number
}

export interface HomePhase extends PhasePeriod {
  readonly id: MissionPhaseId
  readonly label: string
  readonly soldDays: number
  readonly consumedDays: number
}

// `company` est l'entreprise affichée (`missionClientIdOf`), `via` le badge de l'ESN (`viaLabel`).
export interface HomeMission {
  readonly opportunityId: OpportunityId
  readonly title: string
  readonly role: string | null
  readonly daysPerWeek: number | null
  readonly workMode: WorkMode | null
  readonly ongoing: boolean
  readonly company: MissionCompany
  readonly via: string | null
  readonly phases: readonly HomePhase[]
  readonly inProgressWorkstreams: number
  readonly openPoints: number
  readonly reports: readonly HomeReport[]
}

export type MonthReportState =
  { kind: "to_create" } | { kind: "draft"; missing: number } | { kind: "sent"; sentAt: Date }

// Un CRA hors phase est refusé (spec 01) : sans phase qui couvre le mois, il n'a pas d'état.
export function monthReportState(
  mission: Pick<HomeMission, "phases" | "reports">,
  month: Date,
): MonthReportState | null {
  if (!mission.phases.some((phase) => coversMonth(phase, month))) return null
  const report = mission.reports.find((r) => toMonthValue(r.month) === toMonthValue(month))
  if (!report) return { kind: "to_create" }
  return report.sentAt === null
    ? { kind: "draft", missing: report.missing }
    : { kind: "sent", sentAt: report.sentAt }
}

// Jours vendus toujours positifs (CHECK de la migration) : la division ne tombe jamais sur zéro.
export function progressPercent(consumed: number, sold: number): number {
  return Math.min(100, Math.round((consumed / sold) * 100))
}

// Du lundi au vendredi, sans les jours fériés : l'échéance d'un CRA, pas un calendrier de paie.
export function lastWorkingDayOfMonth(month: Date): Date {
  const lastWeek = monthWorkWeeks(month).at(-1)
  if (!lastWeek) throw new Error(`Aucun jour ouvré en ${toMonthValue(month)}`)
  return lastWeek.end
}

// Mois civils de l'étendue des phases, sans ceux qu'aucune ne couvre (trou entre deux phases).
function coveredMonths(phases: readonly PhasePeriod[]): Date[] {
  const span = phasesSpan(phases)
  if (span === null) return []
  const first = monthBounds(span.startDate).startDate
  const count =
    (span.endDate.getUTCFullYear() - first.getUTCFullYear()) * 12 +
    span.endDate.getUTCMonth() -
    first.getUTCMonth() +
    1
  return Array.from({ length: count }, (_, i) => addUtcMonths(first, i)).filter((month) =>
    phases.some((phase) => coversMonth(phase, month)),
  )
}

export type MissionEvent = CalendarEvent<{ kind: "mission"; href: Route }>

// Jour de colonne `@db.Date` : la journée entière de Paris, comme une action.
function dayEvent(id: string, day: Date, title: string, color: string, href: Route): MissionEvent {
  return {
    id,
    title,
    start: zonedDayStart(day),
    end: zonedDayStart(day, 1),
    allDay: true,
    color,
    data: { kind: "mission", href },
  }
}

function eventsOf(mission: HomeMission, color: string): MissionEvent[] {
  const { opportunityId, company } = mission
  const reportsHref = missionReportsPath(company.id, opportunityId)
  const sent = mission.reports.flatMap(({ month, sentAt }) =>
    sentAt === null
      ? []
      : [
          dayEvent(
            `${opportunityId}:sent:${toMonthValue(month)}`,
            sentAt,
            `CRA ${formatMonth(month)} · ${company.name}`,
            color,
            reportsHref,
          ),
        ],
  )
  const toSend = mission.ongoing
    ? coveredMonths(mission.phases)
        .filter((month) => monthReportState(mission, month)?.kind !== "sent")
        .map((month) =>
          dayEvent(
            `${opportunityId}:to-send:${toMonthValue(month)}`,
            lastWorkingDayOfMonth(month),
            `CRA ${formatMonth(month)} à envoyer · ${company.name}`,
            "var(--color-warning)",
            reportsHref,
          ),
        )
    : []
  const phaseEnds = mission.phases.map((phase) =>
    dayEvent(
      `${opportunityId}:phase-end:${phase.id}`,
      phase.endDate,
      `Fin ${phase.label} · ${company.name}`,
      "var(--color-muted-foreground)",
      missionPagePath(company.id, opportunityId),
    ),
  )
  return [...sent, ...toSend, ...phaseEnds]
}

// Couleur de la mission en alternance, comme la maquette : deux missions voisines se distinguent dans une même case.
export function missionAgendaEvents(missions: readonly HomeMission[]): MissionEvent[] {
  return missions.flatMap((mission, index) =>
    eventsOf(mission, index % 2 === 0 ? "var(--color-primary)" : "var(--color-info)"),
  )
}
