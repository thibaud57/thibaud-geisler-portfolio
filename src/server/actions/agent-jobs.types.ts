import type { z } from "zod"

import { assertNever } from "@/lib/assert-never"
import { ATTACHMENT_UNAVAILABLE_MESSAGE } from "@/lib/assistant/attachments"
import { formatShortDateTime } from "@/lib/date-time"
import type { missionJobSchema, pageJobSchema } from "@/lib/schemas/agent-job"
import { isRunConflict, type AgentOsError } from "@/server/agent-os/errors"

import type { RefusalReason } from "./refusal.types"

// `reason` : le refus qui demande à la saisie de retirer les pièces citées
type JobRefusalReason = Extract<RefusalReason, "attachment_unavailable">

// `conflict` : le run a avancé pendant que l'admin lisait le fil, le client recharge la chaîne
export type JobActionResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string; conflict?: true; reason?: JobRefusalReason }

export type PageJobInput = z.infer<typeof pageJobSchema>

// `input` : le client envoie un identifiant brut, la marque `OpportunityId` naît au parse.
export type MissionJobInput = z.input<typeof missionJobSchema>

export interface KeepFailure {
  readonly candidateId: string
  readonly companyName: string | null
  readonly message: string
}

export const INVALID_REQUEST_MESSAGE = "Demande invalide"

const UNREACHABLE_MESSAGE = "agent-os ne répond pas, réessayez plus tard"
const CONFLICT_MESSAGE = "Le run a changé entre-temps, le fil se recharge"
const RUN_MISSING_MESSAGE = "Ce run n'existe plus"
const REFUSED_MESSAGE = "agent-os a refusé la demande"
const UNEXPECTED_MESSAGE = "Réponse inattendue d'agent-os, réessayez plus tard"

interface JobError {
  message: string
  conflict: boolean
  reason?: JobRefusalReason
}

const refused = (message: string): JobError => ({ message, conflict: false })

export function classifyJobError(error: AgentOsError): JobError {
  switch (error.code) {
    case "quota":
      return refused(
        error.resetsAt === null
          ? "Quota atteint, réessayez plus tard"
          : `Quota atteint, reprise possible le ${formatShortDateTime(error.resetsAt)}`,
      )
    case "unreachable":
      return refused(UNREACHABLE_MESSAGE)
    case "rejected":
      if (isRunConflict(error)) return { message: CONFLICT_MESSAGE, conflict: true }
      if (error.reason === "attachment_unavailable") {
        return { ...refused(ATTACHMENT_UNAVAILABLE_MESSAGE), reason: "attachment_unavailable" }
      }
      return refused(error.reason === "run_not_found" ? RUN_MISSING_MESSAGE : REFUSED_MESSAGE)
    case "invalid_request":
    case "unexpected_response":
      return refused(UNEXPECTED_MESSAGE)
    default:
      return assertNever(error)
  }
}
