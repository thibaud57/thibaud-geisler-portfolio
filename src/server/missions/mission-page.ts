import "server-only"

import { notFound } from "next/navigation"

import { companyIdSchema, opportunityIdSchema } from "@/lib/ids"
import { selectMission } from "@/lib/missions/mission-view"
import type { MissionCompany } from "@/lib/missions/missions"
import {
  findClientMissionsForAdmin,
  findMissionClientForAdmin,
  type ClientMission,
} from "@/server/queries/missions"

export interface MissionPageData {
  readonly client: MissionCompany
  readonly missions: readonly ClientMission[]
  readonly mission: ClientMission
}

// Partagé par la page Mission et la page CRA : un paramètre mal formé, un client sans mission ou une mission d'un autre client donnent la même 404.
export async function loadMissionPage(
  companyId: string,
  missionParam: string | undefined,
  now: Date,
): Promise<MissionPageData> {
  const parsedCompanyId = companyIdSchema.safeParse(companyId)
  const parsedMissionId =
    missionParam === undefined ? null : opportunityIdSchema.safeParse(missionParam)
  if (!parsedCompanyId.success || parsedMissionId?.success === false) notFound()

  const [client, missions] = await Promise.all([
    findMissionClientForAdmin(parsedCompanyId.data),
    findClientMissionsForAdmin(parsedCompanyId.data, now),
  ])
  // `selectMission` veut une liste non vide : le motif la prouve au typage.
  const [first, ...rest] = missions
  if (client === null || first === undefined) notFound()

  const mission = selectMission([first, ...rest], parsedMissionId?.data)
  if (mission === null) notFound()

  return { client, missions, mission }
}
