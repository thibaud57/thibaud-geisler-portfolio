"use server"

import "server-only"

import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { missionPhaseIdSchema } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { rowExists } from "@/lib/server-utils"
import { deleteMissionPhase } from "@/server/missions/phases"
import { ok } from "@/server/result"

import { invalidateMissionCaches } from "./_support/mission-caches"
import { deleteEntity } from "./_support/shared"

export async function deleteMissionPhaseAction(
  id: string,
): Promise<DeleteState<"has_activity_reports">> {
  await getCurrentUser()

  const parsedId = missionPhaseIdSchema.safeParse(id)

  return deleteEntity<
    DeleteState<"has_activity_reports">,
    { code: "not_found" | "has_activity_reports" }
  >({
    actionName: "deleteMissionPhase",
    events: { success: "mission_phase:deleted", failure: "mission_phase:delete_failed" },
    successLogFields: { id },
    exists: () => rowExists(prisma.missionPhase, { id }),
    destroy: () =>
      parsedId.success ? deleteMissionPhase(parsedId.data) : Promise.resolve(ok(true)),
    onRefusal: () => ({ ok: false, message: "has_activity_reports" }),
    invalidateCaches: invalidateMissionCaches,
    onSuccess: () => ({ ok: true, message: null }),
    onUnknownError: () => ({ ok: false, message: "unknown_error" }),
  })
}
