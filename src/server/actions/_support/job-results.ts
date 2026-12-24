import "server-only"

import { devRunRefusalMessage } from "@/lib/dev/run-refusals"
import { agentOsErrorLogFields, type AgentOsError } from "@/server/agent-os/errors"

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

/** Un refus propre à un run de dev garde son texte, le reste se lit comme pour un job. */
export const devRunFailure = (error: AgentOsError): JobActionResult<never> => {
  const own = error.code === "rejected" ? devRunRefusalMessage(error.reason) : null
  return own === null ? failure(error) : refusal(own)
}

// `reason` : le motif précis d'un refus d'agent-os, que `code` (« rejected ») ne dit pas.
export const devRunErrorLogFields = (error: AgentOsError) => ({
  ...agentOsErrorLogFields(error),
  reason: error.code === "rejected" ? error.reason : error.code,
})
