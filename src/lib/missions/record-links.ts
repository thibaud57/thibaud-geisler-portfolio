import type { Route } from "next"
import { z } from "zod"

import { withDetail } from "@/lib/admin/detail-links"
import { ADMIN_MISSIONS_PATH, missionPagePath, missionReportsPath } from "@/lib/admin/routes"
import type { CompanyId, OpportunityId } from "@/lib/ids"
import { isOneOf } from "@/lib/is-one-of"

// Les entités du domaine `missions` qu'un agent écrit : celles dont le fil de l'admin ouvre la fiche.
export const MISSION_ENTITIES = [
  "mission",
  "phase",
  "contract-document",
  "activity-report",
  "workstream",
  "workstream-epic",
  "workstream-task",
  "workstream-open-point",
  "workstream-note",
] as const

export type MissionEntity = (typeof MISSION_ENTITIES)[number]

export function isMissionEntity(value: string): value is MissionEntity {
  return isOneOf(MISSION_ENTITIES, value)
}

// Les identifiants sont des uuid : tout autre texte est refusé avant la lecture.
export const missionRecordIdSchema = z.uuid()

// Le cast reste : typedRoutes refuse un segment dynamique qui pourrait contenir « / » ou « ? ».
export function missionRecordPath(entity: MissionEntity, id: string): Route {
  return `${ADMIN_MISSIONS_PATH}/fiche/${entity}/${id}` as Route
}

export interface MissionRecordLocation {
  readonly companyId: CompanyId
  readonly opportunityId: OpportunityId
  readonly tab: "mission" | "reports"
  // Identifiant à ouvrir par `?detail=` : le chantier pour ses éléments, le CRA pour un CRA.
  readonly detailId: string | null
}

// `mission` et `detail` partagent la même requête : `?detail=` seul perdrait la mission.
export function missionRecordHref({
  companyId,
  opportunityId,
  tab,
  detailId,
}: MissionRecordLocation): Route {
  const page =
    tab === "mission"
      ? missionPagePath(companyId, opportunityId)
      : missionReportsPath(companyId, opportunityId)
  return (detailId === null ? page : withDetail(page, detailId)) as Route
}
