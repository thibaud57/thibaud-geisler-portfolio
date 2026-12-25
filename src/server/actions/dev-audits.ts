"use server"

import "server-only"

import { z } from "zod"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { DEV_FINDING_GONE_TOAST, DEV_PROJECT_GONE_TOAST } from "@/lib/admin/toasts"
import { assertNever } from "@/lib/assert-never"
import type { DevAuditKind } from "@/lib/dev/audits"
import { devCardRef } from "@/lib/dev/dev-cards"
import { DEV_CARD_NO_REPO_MESSAGE } from "@/lib/dev/run-refusals"
import { getCurrentUser } from "@/lib/get-current-user"
import { devAuditIdSchema, devFindingIdSchema, type DevAuditId, type DevFindingId } from "@/lib/ids"
import type { StaleError } from "@/lib/record-version"
import { devAuditLaunchSchema } from "@/lib/schemas/dev-audit"
import { devFindingInputSchema, type DevFindingInput } from "@/lib/schemas/dev-finding"
import { createActionLogger, optionalStringField, stringField } from "@/lib/server-utils"
import {
  createFindingCard,
  deleteAudit,
  deleteFinding,
  launchAudit,
  updateFinding,
  type AuditLaunchError,
  type FindingCardError,
} from "@/server/dev/audits"
import { ok, type NotFound } from "@/server/result"

import { devRunErrorLogFields, devRunFailure, refusal } from "./_support/job-results"
import { withFormVersion } from "./_support/record-version"
import {
  deleteEntity,
  deleteResult,
  domainFailure,
  formStateHandlers,
  parseIdOrNotFound,
  saveEntity,
} from "./_support/shared"
import { INVALID_REQUEST_MESSAGE, type JobActionResult } from "./agent-jobs.types"
import type {
  DevAuditDeleteState,
  DevAuditLaunchState,
  DevAuditRunResult,
  DevFindingCardResult,
  DevFindingDeleteState,
  DevFindingFormState,
} from "./dev-audits.types"

const ALREADY_RUNNING_MESSAGE = "Un audit est déjà en cours sur ce projet."
const NO_SITE_MESSAGE = "Ce projet n'a pas de site."
const SITE_BLOCKED_MESSAGE = "Adresse du site interne ou introuvable : vérifiez la fiche du projet."
const SITE_CHANGED_MESSAGE = "L'adresse du site vient de changer : relancez l'audit."

const launchRefusalOf = (error: AuditLaunchError): JobActionResult<never> => {
  switch (error.code) {
    case "project_not_found":
      return refusal(DEV_PROJECT_GONE_TOAST)
    case "no_repo":
      return refusal(DEV_CARD_NO_REPO_MESSAGE)
    case "no_site":
      return refusal(NO_SITE_MESSAGE)
    case "site_blocked":
      return refusal(SITE_BLOCKED_MESSAGE)
    case "site_changed":
      return refusal(SITE_CHANGED_MESSAGE)
    case "audit_active":
      return refusal(ALREADY_RUNNING_MESSAGE)
    case "agent_os":
      return devRunFailure(error.error)
    default:
      return assertNever(error)
  }
}

// Lancer et relancer font le même geste : un audit ne se reprend pas.
function startAudit(actionName: string, rawInput: unknown): Promise<DevAuditRunResult> {
  return createActionLogger(actionName, async ({ log }) => {
    const input = devAuditLaunchSchema.safeParse(rawInput)
    if (!input.success) {
      const [projectMessage] = z.flattenError(input.error).fieldErrors.projectId ?? []
      return refusal(projectMessage ?? INVALID_REQUEST_MESSAGE)
    }

    const { projectId, kind, idempotencyKey } = input.data
    const launched = await launchAudit(projectId, kind, idempotencyKey)
    if (!launched.ok) {
      const { error } = launched
      const fields =
        error.code === "agent_os" ? devRunErrorLogFields(error.error) : { reason: error.code }
      log.warn({ event: "dev_audit:launch_failed", projectId, ...fields })
      if (error.code === "project_not_found") revalidateAdminPages()
      return launchRefusalOf(error)
    }

    revalidateAdminPages()
    log.info({ event: "dev_audit:launched", projectId, ...launched.value })
    return ok(launched.value)
  })
}

export async function launchAuditAction(
  _prevState: DevAuditLaunchState,
  formData: FormData,
): Promise<DevAuditLaunchState> {
  await getCurrentUser()

  const result = await startAudit("launchAudit", {
    projectId: stringField(formData, "projectId"),
    kind: stringField(formData, "kind"),
    idempotencyKey: stringField(formData, "idempotencyKey"),
  })
  return result.ok
    ? { ok: true, errors: {}, message: null, ...result.value }
    : { ok: false, errors: { projectId: [result.message] }, message: null }
}

export async function relaunchAuditAction(
  projectId: string,
  kind: DevAuditKind,
  idempotencyKey: string,
): Promise<DevAuditRunResult> {
  await getCurrentUser()

  return startAudit("relaunchAudit", { projectId, kind, idempotencyKey })
}

const cardRefusalOf = (error: FindingCardError): JobActionResult<never> => {
  switch (error.code) {
    case "card_exists":
      return refusal(`Ce constat a déjà la carte ${devCardRef(error.number)}`)
    case "not_found":
      return refusal(DEV_FINDING_GONE_TOAST)
    default:
      return assertNever(error)
  }
}

export async function createFindingCardAction(id: string): Promise<DevFindingCardResult> {
  await getCurrentUser()

  return createActionLogger("createFindingCard", async ({ log }) => {
    const parsedId = devFindingIdSchema.safeParse(id)
    if (!parsedId.success) return refusal(INVALID_REQUEST_MESSAGE)
    const findingId = parsedId.data

    const created = await createFindingCard(findingId)
    // Refusé ou créé, l'écran se réaligne : un refus dit qu'il était périmé.
    revalidateAdminPages()
    if (!created.ok) {
      const { error } = created
      log.warn({ event: "dev_finding:card_failed", id: findingId, reason: error.code })
      return cardRefusalOf(error)
    }

    log.info({ event: "dev_finding:carded", id: findingId, cardId: created.value.cardId })
    return ok(created.value)
  })
}

export async function updateFindingAction(
  id: string,
  _prevState: DevFindingFormState,
  formData: FormData,
): Promise<DevFindingFormState> {
  await getCurrentUser()

  const values = {
    severity: stringField(formData, "severity"),
    state: optionalStringField(formData, "state"),
  }
  const gone = () =>
    domainFailure<DevFindingInput, "dev_finding_not_found">(
      values,
      {},
      "dev_finding_not_found",
      true,
    )
  const parsedId = parseIdOrNotFound(devFindingIdSchema, id, gone, revalidateAdminPages)
  if (!parsedId.ok) return parsedId.state
  const findingId = parsedId.id

  return saveEntity<
    DevFindingInput,
    DevFindingFormState,
    { id: DevFindingId },
    NotFound | StaleError
  >({
    actionName: "updateFinding",
    events: { success: "dev_finding:updated", failure: "dev_finding:update_failed" },
    schema: devFindingInputSchema,
    input: values,
    persist: withFormVersion(formData, (data: DevFindingInput, version) =>
      updateFinding(findingId, data, version),
    ),
    // L'identifiant seul : titre et détail d'un constat sont privés.
    successLogFields: (_data, { id }) => ({ id }),
    invalidateCaches: revalidateAdminPages,
    onDomainError: gone,
    ...formStateHandlers<DevFindingInput>(values),
  })
}

export async function deleteFindingAction(id: string): Promise<DevFindingDeleteState> {
  await getCurrentUser()

  return deleteEntity<DevFindingDeleteState, DevFindingId, NotFound>({
    ...deleteResult(revalidateAdminPages),
    actionName: "deleteFinding",
    events: { success: "dev_finding:deleted", failure: "dev_finding:delete_failed" },
    rawId: id,
    idSchema: devFindingIdSchema,
    successLogFields: (findingId) => ({ id: findingId }),
    run: deleteFinding,
  })
}

export async function deleteAuditAction(id: string): Promise<DevAuditDeleteState> {
  await getCurrentUser()

  return deleteEntity<DevAuditDeleteState, DevAuditId, NotFound | { code: "run_active" }>({
    ...deleteResult(revalidateAdminPages),
    actionName: "deleteAudit",
    events: { success: "dev_audit:deleted", failure: "dev_audit:delete_failed" },
    rawId: id,
    idSchema: devAuditIdSchema,
    successLogFields: (auditId) => ({ id: auditId }),
    run: deleteAudit,
    refuse: ({ code }) => ({ ok: false, message: code }),
  })
}
