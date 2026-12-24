import "server-only"

import type { AgentOsError } from "@/server/agent-os/errors"

import { classifyJobError, type JobActionResult } from "../agent-jobs.types"

export const refusal = (message: string): JobActionResult<never> => ({ ok: false, message })

export const failure = (error: AgentOsError): JobActionResult<never> => {
  const { message, conflict, reason } = classifyJobError(error)
  return {
    ok: false,
    message,
    ...(conflict ? { conflict: true } : {}),
    ...(reason === undefined ? {} : { reason }),
  }
}
