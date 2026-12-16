import { tz } from "@date-fns/tz"
import { subMonths } from "date-fns"

import type {
  ActionChannel,
  ActionStatus,
  InterviewStatus,
  OpportunityStatus,
  ProjectType,
  RelationStatus,
} from "@/generated/prisma/client"
import { isContactMade } from "@/lib/crm/prospecting-action-status"
import { latestPastDate, TIME_ZONE, zonedDayStartOf, zonedToday } from "@/lib/date-time"
import { missionPeriod } from "@/lib/missions/missions"
import type { PhasePeriod } from "@/lib/missions/phases"

// Dormante se déduit : seul le statut saisi (Active, Archivée) vit en base.
export type CompanyRelationDisplayStatus = RelationStatus | "DORMANTE"

export const COMPANY_RELATION_DISPLAY_STATUSES = [
  "ACTIVE",
  "DORMANTE",
  "ARCHIVEE",
] as const satisfies readonly CompanyRelationDisplayStatus[]

export const DORMANCY_MONTHS = 12

export interface InteractionSources {
  actions: readonly {
    channel: ActionChannel
    status: ActionStatus
    occurredAt: Date
    respondedAt: Date | null
  }[]
  metAts: readonly Date[]
  interviews: readonly { status: InterviewStatus; scheduledAt: Date }[]
  projects: readonly { type: ProjectType; startedAt: Date | null; endedAt: Date | null }[]
  opportunities: readonly {
    status: OpportunityStatus
    startMonth: Date | null
    durationMonths: number | null
    phases: readonly PhasePeriod[]
  }[]
}

// Les phases datent la mission quand elles existent : le mois de début et la durée de l'opportunité ne sont alors qu'une saisie de cadrage.
function missionInteractionAt(
  mission: InteractionSources["opportunities"][number],
  now: Date,
): Date | null {
  const period = missionPeriod(mission)
  // Sans durée, la mission ouverte ne date que de son début.
  if (period === null) {
    return mission.startMonth !== null && mission.startMonth <= now ? mission.startMonth : null
  }
  // Les dates de période sont des jours (minuit UTC) : elles se comparent au jour courant, jamais à l'instant.
  const today = zonedToday(now)
  if (period.startDate > today) return null
  return period.endDate >= today ? now : period.endDate
}

// Un projet client en cours et une mission qui court comptent pour aujourd'hui ; une date future est une saisie erronée.
export function lastInteractionAtOf(sources: InteractionSources, now: Date): Date | null {
  return latestPastDate(
    [
      ...sources.actions.flatMap((action) =>
        isContactMade(action.channel, action.status) ? [action.occurredAt, action.respondedAt] : [],
      ),
      ...sources.metAts,
      ...sources.interviews.flatMap((interview) =>
        interview.status === "FAIT" ? [interview.scheduledAt] : [],
      ),
      ...sources.projects.flatMap((project) =>
        project.type !== "CLIENT"
          ? []
          : [
              project.endedAt && project.endedAt <= now
                ? project.endedAt
                : project.startedAt && project.startedAt <= now
                  ? now
                  : null,
            ],
      ),
      ...sources.opportunities.flatMap((opportunity) =>
        opportunity.status === "ACCEPTEE" ? [missionInteractionAt(opportunity, now)] : [],
      ),
    ],
    now,
  )
}

// Une entreprise jamais contactée n'est pas en sommeil ; Archivée est un jugement saisi qui l'emporte.
export function relationDisplayStatus(
  stored: RelationStatus,
  lastInteractionAt: Date | null,
  now: Date,
): CompanyRelationDisplayStatus {
  if (stored === "ARCHIVEE" || lastInteractionAt === null) return stored
  const threshold = zonedDayStartOf(
    new Date(subMonths(now, DORMANCY_MONTHS, { in: tz(TIME_ZONE) }).getTime()),
  )
  return lastInteractionAt < threshold ? "DORMANTE" : stored
}
