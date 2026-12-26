import "server-only"

import { devRunRefusalMessage } from "@/lib/dev/run-refusals"
import { agentOsErrorLogFields, type AgentOsError } from "@/server/agent-os/errors"

import { classifyJobError, type JobActionResult } from "../agent-jobs.types"

export type JobFailure = Extract<JobActionResult<never>, { ok: false }>

export const refusal = (message: string): JobFailure => ({ ok: false, message })

export const failure = (error: AgentOsError): JobFailure => {
  const { message, conflict, reason } = classifyJobError(error)
  return {
    ok: false,
    message,
    ...(conflict ? { conflict: true } : {}),
    ...(reason === undefined ? {} : { reason }),
  }
}

/** Un refus propre à un run de dev garde son texte, le reste se lit comme pour un job. */
export const devRunFailure = (error: AgentOsError): JobFailure => {
  const own = error.code === "rejected" ? devRunRefusalMessage(error.reason) : null
  return own === null ? failure(error) : refusal(own)
}

// `reason` : le motif précis d'un refus d'agent-os, que `code` (« rejected ») ne dit pas.
const devRunErrorLogFields = (error: AgentOsError) => ({
  ...agentOsErrorLogFields(error),
  reason: error.code === "rejected" ? error.reason : error.code,
})

// Un refus du domaine : l'échec d'agent-os qu'il porte, sinon son code.
type DevRunDomainRefusal =
  | { readonly code: "agent_os"; readonly error: AgentOsError }
  | { readonly code: string; readonly error?: never }

export const devRunRefusalLogFields = (refused: DevRunDomainRefusal) =>
  refused.error === undefined ? { reason: refused.code } : devRunErrorLogFields(refused.error)
