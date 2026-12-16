import "server-only"

import { assertNever } from "@/lib/assert-never"
import { notFoundMessage } from "@/server/mcp/results"

type ItemErrorCode = "workstream_not_found" | "not_found" | "opened_in_future"

// Erreurs communes aux éléments d'un chantier : l'agent apprend où relire l'id attendu.
export function itemErrorMessage(error: { code: ItemErrorCode }, noun: string): string {
  switch (error.code) {
    case "workstream_not_found":
      return "No workstream has this workstreamId. Read the workstreams of the mission with missions_query (entity workstream, filters.missionId), then call the tool again."
    case "not_found":
      return notFoundMessage("missions", noun)
    case "opened_in_future":
      return "openedOn cannot be a future day. Send today or an earlier day, or omit it to take today."
    default:
      return assertNever(error.code)
  }
}
