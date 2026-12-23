import "server-only"

import type { AgentOsError } from "@/server/agent-os/errors"

import { classifyJobError, type JobActionResult } from "../agent-jobs.types"

export const refusal = (message: string): JobActionResult<never> => ({ ok: false, message })

export const failure = (error: AgentOsError): JobActionResult<never> => {
  const { message, conflict } = classifyJobError(error)
  return conflict ? { ok: false, message, conflict: true } : { ok: false, message }
}
