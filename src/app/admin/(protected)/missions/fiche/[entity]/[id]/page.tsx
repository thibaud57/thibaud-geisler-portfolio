import { notFound, redirect } from "next/navigation"

import { getCurrentUser } from "@/lib/get-current-user"
import {
  isMissionEntity,
  missionRecordHref,
  missionRecordIdSchema,
} from "@/lib/missions/record-links"
import { findMissionRecordLocation } from "@/server/queries/missions"

// Adresse stable d'une fiche de mission écrite par un agent : le fil de l'admin ne connaît pas la page qui la montre.
export default async function MissionRecordPage({
  params,
}: PageProps<"/admin/missions/fiche/[entity]/[id]">) {
  await getCurrentUser()
  const { entity, id } = await params
  const parsedId = missionRecordIdSchema.safeParse(id)
  if (!isMissionEntity(entity) || !parsedId.success) notFound()

  const location = await findMissionRecordLocation(entity, parsedId.data)
  if (!location) notFound()

  redirect(missionRecordHref(location))
}
