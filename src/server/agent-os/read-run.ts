import "server-only"

import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { ok } from "@/server/result"

import { getRun, type AgentOsRun } from "./client"
import { isRunNotFound, type AgentOsResult } from "./errors"

/** Le run, ou `null` quand agent-os l'a purgé ; toute autre erreur interdit de conclure. */
export async function getRunIfKept(
  runId: string,
  signal?: AbortSignal,
): Promise<AgentOsResult<AgentOsRun | null>> {
  const read = await getRun(runId, signal)
  if (read.ok) return read
  return isRunNotFound(read.error) ? ok(null) : read
}

/** Un run purgé ne tourne plus ; toute autre erreur interdit de trancher. */
export async function isRunStillActive(runId: string): Promise<AgentOsResult<boolean>> {
  const state = await getRunIfKept(runId)
  if (!state.ok) return state
  return ok(state.value !== null && isActiveRunStatus(state.value.status))
}
