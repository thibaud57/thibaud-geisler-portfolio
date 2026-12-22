import "server-only"

import { assertNever } from "@/lib/assert-never"
import { notFoundMessage } from "@/server/mcp/results"
import type { WorkstreamEpicError } from "@/server/missions/workstream-epics"
import type { OpenPointError } from "@/server/missions/workstream-open-points"
import type { WorkstreamTaskError } from "@/server/missions/workstream-tasks"

type ItemErrorCode = (WorkstreamEpicError | WorkstreamTaskError | OpenPointError)["code"]

// Erreurs communes aux éléments d'un chantier : l'agent apprend où relire l'id attendu.
export function itemErrorMessage(error: { code: ItemErrorCode }, noun: string): string {
  switch (error.code) {
    case "workstream_not_found":
      return "No workstream has this workstreamId. Read the workstreams of the mission with missions_query (entity workstream, filters.missionId), then call the tool again."
    case "not_found":
      return notFoundMessage("missions", noun)
    case "epic_not_found":
      return "No epic of this workstream has this epicId. Read the epics of the workstream with missions_fetch (entity workstream), create one with missions_create (entity workstream-epic), or send null."
    case "name_taken":
      return "An epic of this workstream already has this name. Read its id with missions_fetch on the workstream and use it, or send another name."
    case "opened_in_future":
      return "openedOn cannot be a future day. Send today or an earlier day, or omit it to take today."
    default:
      return assertNever(error.code)
  }
}
