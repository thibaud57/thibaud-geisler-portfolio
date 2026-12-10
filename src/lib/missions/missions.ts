import type { OpportunityStatus } from "@/generated/prisma/client"
import { missionPeriodEnd } from "@/lib/crm/company-relation-status"

import { phasesSpan, type PhasePeriod } from "./phases"

export interface MissionTimeline {
  readonly status: OpportunityStatus
  readonly startMonth: Date | null
  readonly durationMonths: number | null
  readonly phases: readonly PhasePeriod[]
}

// Avec des phases, la mission court de la première à la dernière, trous compris ; sans phase, `startMonth` et la durée saisis en tiennent lieu.
export function isMissionOngoing(mission: MissionTimeline, today: Date): boolean {
  if (mission.status !== "ACCEPTEE") return false
  const span = phasesSpan(mission.phases)
  if (span !== null) return span.startDate <= today && today <= span.endDate
  if (mission.startMonth === null || mission.startMonth > today) return false
  return (
    mission.durationMonths === null ||
    missionPeriodEnd(mission.startMonth, mission.durationMonths) > today
  )
}

interface OpportunityParties {
  readonly clientId: string | null
  readonly intermediaryId: string | null
}

export function missionClientIdOf(opportunity: OpportunityParties): string | null {
  return opportunity.clientId ?? opportunity.intermediaryId
}

// Avec un intermédiaire, c'est lui qui contracte ; sinon le client.
export function proposedContractorIdOf(opportunity: OpportunityParties): string | null {
  return opportunity.intermediaryId ?? opportunity.clientId
}
