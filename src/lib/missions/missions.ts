import type { Route } from "next"

import type { OpportunityStatus } from "@/generated/prisma/client"
import { missionPagePath } from "@/lib/admin/routes"
import { missionPeriodEnd } from "@/lib/crm/company-relation-status"
import { companyIdSchema, opportunityIdSchema, type CompanyId } from "@/lib/ids"

import { dayInPeriod, phasesSpan, type PhasePeriod } from "./phases"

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
  if (span !== null) return dayInPeriod(today, span)
  if (mission.startMonth === null || mission.startMonth > today) return false
  return (
    mission.durationMonths === null ||
    missionPeriodEnd(mission.startMonth, mission.durationMonths) > today
  )
}

// Période bornée d'une mission : ses phases, sinon le mois de début et la durée saisis ; `null` tant qu'elle n'a ni l'un ni l'autre.
export function missionPeriod(
  mission: Pick<MissionTimeline, "startMonth" | "durationMonths" | "phases">,
): PhasePeriod | null {
  const span = phasesSpan(mission.phases)
  if (span !== null) return span
  return mission.startMonth !== null && mission.durationMonths !== null
    ? {
        startDate: mission.startMonth,
        endDate: missionPeriodEnd(mission.startMonth, mission.durationMonths),
      }
    : null
}

// Client, intermédiaire ou cocontractant d'une mission : ce que les écrans de mission affichent d'une entreprise.
export interface MissionCompany {
  readonly id: CompanyId
  readonly name: string
  readonly logoFilename: string | null
}

interface OpportunityParties<Id extends string = string> {
  readonly clientId: Id | null
  readonly intermediaryId: Id | null
}

export function missionClientIdOf(opportunity: OpportunityParties): string | null {
  return opportunity.clientId ?? opportunity.intermediaryId
}

export const MISSION_LINK_LABEL = "Suivi de mission"

interface MissionLinkSource extends OpportunityParties {
  readonly id: string
  readonly status: OpportunityStatus
}

// Seule une opportunité acceptée, avec un client ou un intermédiaire, se range dans le suivi, sous cette entreprise.
export function missionTrackingCompanyIdOf(
  opportunity: Pick<MissionLinkSource, "status" | "clientId" | "intermediaryId">,
): string | null {
  return opportunity.status === "ACCEPTEE" ? missionClientIdOf(opportunity) : null
}

// La page de suivi de l'opportunité, ouverte sur sa mission.
export function missionHrefOf(opportunity: MissionLinkSource): Route | null {
  const companyId = missionTrackingCompanyIdOf(opportunity)
  return companyId === null
    ? null
    : missionPagePath(companyIdSchema.parse(companyId), opportunityIdSchema.parse(opportunity.id))
}

// Avec un intermédiaire, c'est lui qui contracte ; sinon le client.
export function proposedContractorIdOf<Id extends string>(
  opportunity: OpportunityParties<Id>,
): Id | null {
  return opportunity.intermediaryId ?? opportunity.clientId
}
