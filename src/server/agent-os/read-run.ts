import "server-only"

import { ok } from "@/server/result"

import { getRun, type AgentOsRun } from "./client"
import { isRunNotFound, type AgentOsResult } from "./errors"

/** Le run, ou `null` quand agent-os l'a purgé ; toute autre erreur interdit de conclure. */
export async function getRunIfKept(runId: string): Promise<AgentOsResult<AgentOsRun | null>> {
  const read = await getRun(runId)
  if (read.ok) return read
  return isRunNotFound(read.error) ? ok(null) : read
}
