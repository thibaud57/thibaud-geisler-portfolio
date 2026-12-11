"use server"

import "server-only"

import { assertNever } from "@/lib/assert-never"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import { missionPhaseIdSchema, opportunityIdSchema, type MissionPhaseId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { phaseFormSchema, type PhaseFormInput } from "@/lib/schemas/mission-phase"
import { rowExists, stringField } from "@/lib/server-utils"
import { deleteMissionPhase } from "@/server/missions/phases"
import {
  savePhaseWithDocument,
  type PhaseTarget,
  type PhaseWithDocumentError,
} from "@/server/missions/phase-with-document"
import { ok, type DomainResult } from "@/server/result"

import { invalidateActiveClientCaches } from "./_support/mission-caches"
import { chosenFile, missionFileErrorText } from "./_support/mission-file"
import { withFormVersion } from "./_support/record-version"
import {
  type ActionEvents,
  deleteEntity,
  domainFailure,
  type DomainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import type {
  PhaseFormField,
  PhaseFormMessage,
  PhaseFormState,
  PhaseFormValues,
} from "./mission-phases.types"

function collectValues(formData: FormData): PhaseFormValues {
  return {
    label: stringField(formData, "label"),
    contractorId: stringField(formData, "contractorId"),
    startDate: stringField(formData, "startDate"),
    endDate: stringField(formData, "endDate"),
    dailyRate: stringField(formData, "dailyRate"),
    soldDays: stringField(formData, "soldDays"),
    documentMode: stringField(formData, "documentMode"),
    documentId: stringField(formData, "documentId"),
    documentVersion: stringField(formData, "documentVersion"),
    kind: stringField(formData, "kind"),
    reference: stringField(formData, "reference"),
    signedAt: stringField(formData, "signedAt"),
  }
}

// Le bloc `document` se reconstruit du mode choisi : un mode inconnu ou vide tombe sur l'union du schéma.
function toFormInput(values: PhaseFormValues): unknown {
  const fields = { kind: values.kind, reference: values.reference, signedAt: values.signedAt }
  return {
    phase: {
      label: values.label,
      contractorId: values.contractorId,
      startDate: values.startDate,
      endDate: values.endDate,
      dailyRate: values.dailyRate,
      soldDays: values.soldDays,
    },
    document:
      values.documentMode === "existing"
        ? { mode: "existing", id: values.documentId, version: values.documentVersion, fields }
        : values.documentMode === "new"
          ? { mode: "new", fields }
          : { mode: values.documentMode },
  }
}

// Chemin d'une erreur du schéma imbriqué : `phase.<champ>` et `document.fields.<champ>` portent le nom du champ du formulaire, le reste du bloc revient sur `document`.
function validationErrors(values: PhaseFormValues): Partial<Record<PhaseFormField, string[]>> {
  const issues = phaseFormSchema.safeParse(toFormInput(values)).error?.issues ?? []
  const grouped = Object.groupBy(issues, ({ path }) =>
    path[0] === "phase" ? String(path[1]) : path[1] === "fields" ? String(path[2]) : "document",
  )
  return Object.fromEntries(
    Object.entries(grouped).map(([field, fieldIssues]) => [
      field,
      (fieldIssues ?? []).map((issue) => issue.message),
    ]),
  )
}

const failure = domainFailure<PhaseFormValues, PhaseFormMessage, PhaseFormField>

const OVERLAP_TEXT = "Cette période chevauche une autre phase de la mission"
const INVALID_PERIOD_TEXT = "La fin ne peut pas précéder le début"
const REPORTS_OUTSIDE_TEXT = "Des CRA existent hors de cette période"
const OTHER_CONTRACTOR_TEXT = "Cette pièce appartient à une autre entreprise que le cocontractant"
const DOCUMENT_GONE_TEXT = "Cette pièce n'existe plus, recharge la page"
const CONTRACTOR_GONE_TEXT = "Cette entreprise n'existe plus, recharge la page"

type MissingTarget = "opportunity_not_found" | "mission_phase_not_found"

// `not_found` désigne l'opportunité à la création, la phase ensuite.
function mapDomainError(
  error: PhaseWithDocumentError,
  values: PhaseFormValues,
  notFound: MissingTarget,
): DomainFailure<PhaseFormState> {
  switch (error.code) {
    case "not_found":
      return failure(values, {}, notFound, true)
    case "opportunity_not_accepted":
      return failure(values, {}, "opportunity_not_accepted")
    case "contractor_not_found":
    case "company_not_found":
      return failure(values, { contractorId: [CONTRACTOR_GONE_TEXT] }, null)
    case "document_not_found":
      return failure(values, { document: [DOCUMENT_GONE_TEXT] }, null)
    case "document_other_contractor":
      return failure(values, { document: [OTHER_CONTRACTOR_TEXT] }, null)
    case "phase_overlap":
      return failure(values, { startDate: [OVERLAP_TEXT], endDate: [OVERLAP_TEXT] }, null)
    case "invalid_period":
      return failure(values, { endDate: [INVALID_PERIOD_TEXT] }, null)
    case "activity_reports_outside_period":
      return failure(
        values,
        { startDate: [REPORTS_OUTSIDE_TEXT], endDate: [REPORTS_OUTSIDE_TEXT] },
        null,
      )
    case "stale":
      return failure(values, {}, "record_stale")
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return failure(values, { document: [missionFileErrorText(error)] }, null)
    default:
      return assertNever(error)
  }
}

function savePhase(
  actionName: string,
  events: ActionEvents,
  formData: FormData,
  notFound: MissingTarget,
  persist: (
    data: PhaseFormInput,
  ) => Promise<DomainResult<{ id: MissionPhaseId }, PhaseWithDocumentError>>,
): Promise<PhaseFormState> {
  const values = collectValues(formData)
  const handlers = formStateHandlers<PhaseFormValues>(values)

  return saveEntity<PhaseFormInput, PhaseFormState, { id: MissionPhaseId }, PhaseWithDocumentError>(
    {
      actionName,
      events,
      schema: phaseFormSchema,
      input: toFormInput(values),
      persist,
      successLogFields: (_data, written) => ({ id: written.id }),
      invalidateCaches: invalidateActiveClientCaches,
      // Tout refus de la phase invalide : la pièce existante a pu être modifiée avant, et le formulaire rouvert garderait sa version périmée.
      onDomainError: (error) => ({ ...mapDomainError(error, values, notFound), invalidate: true }),
      ...handlers,
      // `stale` passe par `onStale`, qui n'invalide pas : la pièce existante a pu être mise à jour avant que la phase soit refusée.
      onStale: () => {
        invalidateActiveClientCaches()
        return handlers.onStale()
      },
      onValidationError: () => ({
        ok: false,
        errors: validationErrors(values),
        message: null,
        values,
      }),
    },
  )
}

export async function createMissionPhaseAction(
  rawOpportunityId: string,
  _prevState: PhaseFormState,
  formData: FormData,
): Promise<PhaseFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    opportunityIdSchema,
    rawOpportunityId,
    () => mapDomainError({ code: "not_found" }, collectValues(formData), "opportunity_not_found"),
    invalidateActiveClientCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const target: PhaseTarget = { kind: "create", opportunityId: parsedId.id }
  const file = chosenFile(formData)

  return savePhase(
    "createMissionPhase",
    { success: "mission_phase:created", failure: "mission_phase:create_failed" },
    formData,
    "opportunity_not_found",
    (data) => savePhaseWithDocument(target, data, file),
  )
}

export async function updateMissionPhaseAction(
  id: string,
  _prevState: PhaseFormState,
  formData: FormData,
): Promise<PhaseFormState> {
  await getCurrentUser()

  const parsedId = parseIdOrNotFound(
    missionPhaseIdSchema,
    id,
    () => mapDomainError({ code: "not_found" }, collectValues(formData), "mission_phase_not_found"),
    invalidateActiveClientCaches,
  )
  if (!parsedId.ok) return parsedId.state
  const phaseId = parsedId.id
  const file = chosenFile(formData)

  return savePhase(
    "updateMissionPhase",
    { success: "mission_phase:updated", failure: "mission_phase:update_failed" },
    formData,
    "mission_phase_not_found",
    withFormVersion(formData, (data: PhaseFormInput, expectedVersion) =>
      savePhaseWithDocument({ kind: "update", id: phaseId, expectedVersion }, data, file),
    ),
  )
}

export async function deleteMissionPhaseAction(
  id: string,
): Promise<DeleteState<"has_activity_reports">> {
  await getCurrentUser()

  const parsedId = missionPhaseIdSchema.safeParse(id)

  return deleteEntity<
    DeleteState<"has_activity_reports">,
    { code: "not_found" | "has_activity_reports" }
  >({
    actionName: "deleteMissionPhase",
    events: { success: "mission_phase:deleted", failure: "mission_phase:delete_failed" },
    successLogFields: { id },
    exists: () => rowExists(prisma.missionPhase, { id }),
    destroy: () =>
      parsedId.success ? deleteMissionPhase(parsedId.data) : Promise.resolve(ok(true)),
    onRefusal: () => ({ ok: false, message: "has_activity_reports" }),
    invalidateCaches: invalidateActiveClientCaches,
    onSuccess: () => ({ ok: true, message: null }),
    onUnknownError: () => ({ ok: false, message: "unknown_error" }),
  })
}
