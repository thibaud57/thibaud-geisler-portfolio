import type { DeleteState, FormActionState } from "@/lib/form-state"
import type { DevAuditId, DevCardId, DevProjectId } from "@/lib/ids"
import type { RecordStaleMessage } from "@/lib/record-version"
import type { DevFindingInput } from "@/lib/schemas/dev-finding"
import type { AuditRemovalError } from "@/server/dev/audits"

import type { JobActionResult } from "./agent-jobs.types"

export type DevAuditRunResult = JobActionResult<{ id: DevAuditId; runId: string }>

// Tout refus d'un lancement se lit sous le champ « Projet », le seul de la modale.
export type DevAuditLaunchState = FormActionState<
  { projectId: DevProjectId },
  never,
  "projectId",
  { readonly id: DevAuditId; readonly runId: string }
>

export type DevAuditDeleteState = DeleteState<Exclude<AuditRemovalError["code"], "not_found">>

export type DevFindingCardResult = JobActionResult<{ cardId: DevCardId; number: number }>

export type DevFindingFormState = FormActionState<
  DevFindingInput,
  "dev_finding_not_found" | RecordStaleMessage | "unknown_error"
>

export type DevFindingDeleteState = DeleteState
