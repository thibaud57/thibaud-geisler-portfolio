import { tz } from "@date-fns/tz"
import { addMonths, subDays } from "date-fns"
import type { Route } from "next"

import type { ContractStatus, OpportunityStatus, Prisma } from "@/generated/prisma/client"
import { missionPagePath, missionReportsPath } from "@/lib/admin/routes"
import { companyIdSchema, opportunityIdSchema, type CompanyId } from "@/lib/ids"

import { dayInPeriod, phasesSpan, type PhasePeriod } from "./phases"

export interface MissionTimeline {
  readonly status: OpportunityStatus
  readonly startMonth: Date | null
  readonly durationMonths: number | null
  readonly phases: readonly PhasePeriod[]
}

// Le suivi ne porte que le freelance : un CDI, un stage ou une alternance acceptés restent des opportunités du CRM.
export const MISSION_OPPORTUNITY_WHERE = {
  status: "ACCEPTEE",
  contract: "FREELANCE",
} as const satisfies Prisma.OpportunityWhereInput

export function isFreelanceContract(contract: ContractStatus | null): boolean {
  return contract === MISSION_OPPORTUNITY_WHERE.contract
}

export function isMissionOpportunity(opportunity: {
  readonly status: OpportunityStatus
  readonly contract: ContractStatus | null
}): boolean {
  return (
    opportunity.status === MISSION_OPPORTUNITY_WHERE.status &&
    isFreelanceContract(opportunity.contract)
  )
}

// Mois civils lus en UTC, comme la colonne `@db.Date` de `startMonth`.
const UTC = tz("UTC")

// Fin de la période d'une mission bornée : début plus durée, en mois civils.
export function missionPeriodEnd(startMonth: Date, durationMonths: number): Date {
  return new Date(addMonths(startMonth, durationMonths, { in: UTC }).getTime())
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

// Période bornée d'une mission, fin incluse comme celle des phases : ses phases, sinon le mois de début et la durée saisis ; `null` tant qu'elle n'a ni l'un ni l'autre.
export function missionPeriod(
  mission: Pick<MissionTimeline, "startMonth" | "durationMonths" | "phases">,
): PhasePeriod | null {
  const span = phasesSpan(mission.phases)
  if (span !== null) return span
  return mission.startMonth !== null && mission.durationMonths !== null
    ? {
        startDate: mission.startMonth,
        endDate: new Date(
          subDays(missionPeriodEnd(mission.startMonth, mission.durationMonths), 1, {
            in: UTC,
          }).getTime(),
        ),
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

// Même règle que `missionClientIdOf`, sur les entreprises chargées.
export function missionClientOf<C>(opportunity: {
  readonly client: C | null
  readonly intermediary: C | null
}): C | null {
  return opportunity.client ?? opportunity.intermediary
}

// L'intermédiaire, seulement quand un client final passe par lui : sans client, il est lui-même le client.
export function viaCompanyOf<I>(opportunity: {
  readonly client: unknown
  readonly intermediary: I | null
}): I | null {
  return opportunity.client !== null ? opportunity.intermediary : null
}

export const MISSION_LINK_LABEL = "Suivi de mission"

interface MissionLinkSource extends OpportunityParties {
  readonly id: string
  readonly status: OpportunityStatus
  readonly contract: ContractStatus | null
}

// Seule une mission avec un client ou un intermédiaire se range dans le suivi, sous cette entreprise.
export function missionTrackingCompanyIdOf(
  opportunity: Pick<MissionLinkSource, "status" | "contract" | "clientId" | "intermediaryId">,
): string | null {
  return isMissionOpportunity(opportunity) ? missionClientIdOf(opportunity) : null
}

function missionRouteOf(
  opportunity: MissionLinkSource,
  path: typeof missionPagePath,
): Route | null {
  const companyId = missionTrackingCompanyIdOf(opportunity)
  return companyId === null
    ? null
    : path(companyIdSchema.parse(companyId), opportunityIdSchema.parse(opportunity.id))
}

// La page de suivi de l'opportunité, ouverte sur sa mission.
export function missionHrefOf(opportunity: MissionLinkSource): Route | null {
  return missionRouteOf(opportunity, missionPagePath)
}

export function missionReportsHrefOf(opportunity: MissionLinkSource): Route | null {
  return missionRouteOf(opportunity, missionReportsPath)
}

// Avec un intermédiaire, c'est lui qui contracte ; sinon le client.
export function proposedContractorIdOf<Id extends string>(
  opportunity: OpportunityParties<Id>,
): Id | null {
  return opportunity.intermediaryId ?? opportunity.clientId
}
