"use server"

import "server-only"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { ADMIN_MISSIONS_PATH } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import type { DeleteState } from "@/lib/form-state"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  activityReportDocumentIdSchema,
  activityReportIdSchema,
  companyToolIdSchema,
  opportunityIdSchema,
  type ActivityReportDocumentId,
  type ActivityReportId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import {
  activityReportFormSchema,
  activityReportRecipientsFormSchema,
  type ActivityReportFormInput,
  type ActivityReportRecipientsFormInput,
} from "@/lib/schemas/activity-report"
import {
  activityReportDocumentFormSchema,
  type ActivityReportDocumentFormInput,
} from "@/lib/schemas/activity-report-document"
import { rowExists, stringField, stringValues } from "@/lib/server-utils"
import {
  depositActivityReportDocument,
  removeActivityReportDocument,
  type ActivityReportDocumentError,
} from "@/server/missions/activity-report-documents"
import {
  createActivityReport,
  deleteActivityReport,
  setActivityReportRecipients,
  updateActivityReport,
  type ActivityReportError,
} from "@/server/missions/activity-reports"
import { ok, type DomainResult } from "@/server/result"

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
  ActivityReportDocumentFormMessage,
  ActivityReportDocumentFormState,
  ActivityReportFormMessage,
  ActivityReportFormState,
} from "./activity-reports.types"

// Un CRA, ses documents et ses destinataires se lisent sur les écrans de suivi de mission.
function invalidateActivityReportCaches(): void {
  revalidatePath(ADMIN_MISSIONS_PATH)
}

function collectValues(formData: FormData): ActivityReportFormState["values"] {
  return {
    month: stringField(formData, "month"),
    phaseId: stringField(formData, "phaseId"),
    workedDays: stringField(formData, "workedDays"),
    sentAt: stringField(formData, "sentAt"),
    content: stringField(formData, "content"),
    recipientIds: stringValues(formData, "recipientIds"),
  }
}

const failure = domainFailure<ActivityReportFormInput, ActivityReportFormMessage>

function mapDomainError(
  error: ActivityReportError,
  values: ActivityReportFormState["values"],
): DomainFailure<ActivityReportFormState> {
  switch (error.code) {
    case "not_found":
      return failure(values, {}, "activity_report_not_found", true)
    case "opportunity_not_accepted":
      return failure(values, {}, "opportunity_not_accepted", true)
    case "month_taken":
      return failure(values, { month: ["Un CRA existe déjà pour ce mois"] }, null)
    case "phase_not_in_mission":
      return failure(values, { phaseId: ["Cette phase n'appartient pas à cette mission"] }, null)
    case "phase_outside_month":
      return failure(values, { phaseId: ["Cette phase ne couvre pas ce mois"] }, null)
    case "recipient_not_candidate":
      return failure(
        values,
        { recipientIds: ["Un destinataire n'est plus candidat, recharge la page"] },
        null,
        true,
      )
    case "stale":
      return failure(values, {}, "record_stale")
    default:
      return assertNever(error)
  }
}

const parseReportTargetId = <TSchema extends z.ZodType>(
  schema: TSchema,
  raw: string,
  formData: FormData,
) =>
  parseIdOrNotFound(
    schema,
    raw,
    () => mapDomainError({ code: "not_found" }, collectValues(formData)),
    invalidateActivityReportCaches,
  )

interface WrittenActivityReport {
  id: ActivityReportId
}

function saveActivityReport<TInput extends object, TValue>(
  actionName: string,
  events: ActionEvents,
  schema: z.ZodType<TInput>,
  formData: FormData,
  persist: (data: TInput) => Promise<DomainResult<TValue, ActivityReportError | StaleError>>,
  successLogFields: (data: TInput, written: TValue) => Record<string, unknown>,
): Promise<ActivityReportFormState> {
  const values = collectValues(formData)

  return saveEntity<TInput, ActivityReportFormState, TValue, ActivityReportError | StaleError>({
    actionName,
    events,
    schema,
    input: values,
    persist,
    successLogFields,
    invalidateCaches: invalidateActivityReportCaches,
    onDomainError: (error) => mapDomainError(error, values),
    ...formStateHandlers(values),
  })
}

export async function createActivityReportAction(
  rawOpportunityId: string,
  _prevState: ActivityReportFormState,
  formData: FormData,
): Promise<ActivityReportFormState> {
  await getCurrentUser()

  const parsedId = parseReportTargetId(opportunityIdSchema, rawOpportunityId, formData)
  if (!parsedId.ok) return parsedId.state
  const opportunityId = parsedId.id

  return saveActivityReport(
    "createActivityReport",
    { success: "activity_report:created", failure: "activity_report:create_failed" },
    activityReportFormSchema,
    formData,
    ({ recipientIds, ...input }: ActivityReportFormInput) =>
      createActivityReport(opportunityId, input, recipientIds),
    (_data, report: WrittenActivityReport) => ({ id: report.id }),
  )
}

export async function updateActivityReportAction(
  id: string,
  _prevState: ActivityReportFormState,
  formData: FormData,
): Promise<ActivityReportFormState> {
  await getCurrentUser()

  const parsedId = parseReportTargetId(activityReportIdSchema, id, formData)
  if (!parsedId.ok) return parsedId.state
  const reportId = parsedId.id

  return saveActivityReport(
    "updateActivityReport",
    { success: "activity_report:updated", failure: "activity_report:update_failed" },
    activityReportFormSchema,
    formData,
    withFormVersion(formData, ({ recipientIds, ...patch }: ActivityReportFormInput, version) =>
      updateActivityReport(reportId, patch, version, recipientIds),
    ),
    (_data, report: WrittenActivityReport) => ({ id: report.id }),
  )
}

export async function setActivityReportRecipientsAction(
  id: string,
  _prevState: ActivityReportFormState,
  formData: FormData,
): Promise<ActivityReportFormState> {
  await getCurrentUser()

  const parsedId = parseReportTargetId(activityReportIdSchema, id, formData)
  if (!parsedId.ok) return parsedId.state
  const reportId = parsedId.id

  return saveActivityReport(
    "setActivityReportRecipients",
    { success: "activity_report:recipients_set", failure: "activity_report:recipients_set_failed" },
    activityReportRecipientsFormSchema,
    formData,
    ({ recipientIds }: ActivityReportRecipientsFormInput) =>
      setActivityReportRecipients(reportId, recipientIds),
    (data) => ({ id: reportId, recipients: data.recipientIds.length }),
  )
}

export async function deleteActivityReportAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  const parsedId = activityReportIdSchema.safeParse(id)

  return deleteEntity<DeleteState, { code: "not_found" }>({
    actionName: "deleteActivityReport",
    events: { success: "activity_report:deleted", failure: "activity_report:delete_failed" },
    successLogFields: { id },
    exists: () => rowExists(prisma.activityReport, { id }),
    destroy: () =>
      parsedId.success ? deleteActivityReport(parsedId.data) : Promise.resolve(ok(true)),
    onRefusal: assertNever,
    invalidateCaches: invalidateActivityReportCaches,
    onSuccess: () => ({ ok: true, message: null }),
    onUnknownError: () => ({ ok: false, message: "unknown_error" }),
  })
}

const documentFailure = domainFailure<
  ActivityReportDocumentFormInput,
  ActivityReportDocumentFormMessage
>

function mapDocumentError(
  error: ActivityReportDocumentError,
): DomainFailure<ActivityReportDocumentFormState> {
  switch (error.code) {
    case "report_not_found":
      return documentFailure(undefined, {}, "activity_report_not_found", true)
    case "tool_not_expected":
      return documentFailure(undefined, {}, "tool_not_expected", true)
    case "not_found":
      return documentFailure(undefined, {}, "activity_report_document_not_found", true)
    case "file_empty":
    case "file_too_large":
    case "file_type_not_allowed":
    case "file_type_mismatch":
      return documentFailure(undefined, { file: [missionFileErrorText(error)] }, null)
    default:
      return assertNever(error)
  }
}

export async function depositActivityReportDocumentAction(
  rawReportId: string,
  rawToolId: string,
  _prevState: ActivityReportDocumentFormState,
  formData: FormData,
): Promise<ActivityReportDocumentFormState> {
  await getCurrentUser()

  const reportId = parseIdOrNotFound(
    activityReportIdSchema,
    rawReportId,
    () => mapDocumentError({ code: "report_not_found" }),
    invalidateActivityReportCaches,
  )
  if (!reportId.ok) return reportId.state
  const toolId = parseIdOrNotFound(
    companyToolIdSchema,
    rawToolId,
    () => mapDocumentError({ code: "tool_not_expected" }),
    invalidateActivityReportCaches,
  )
  if (!toolId.ok) return toolId.state

  return saveEntity<
    ActivityReportDocumentFormInput,
    ActivityReportDocumentFormState,
    { id: ActivityReportDocumentId },
    ActivityReportDocumentError
  >({
    actionName: "depositActivityReportDocument",
    events: {
      success: "activity_report_document:deposited",
      failure: "activity_report_document:deposit_failed",
    },
    schema: activityReportDocumentFormSchema,
    input: { file: chosenFile(formData) },
    persist: ({ file }) => depositActivityReportDocument(reportId.id, toolId.id, file),
    successLogFields: ({ file }, document) => ({
      id: document.id,
      reportId: reportId.id,
      toolId: toolId.id,
      size: file.size,
    }),
    invalidateCaches: invalidateActivityReportCaches,
    onDomainError: mapDocumentError,
    // Le fichier choisi reste dans le champ du navigateur : le formulaire ne réaffiche aucune saisie.
    ...formStateHandlers<ActivityReportDocumentFormInput>(undefined),
  })
}

export async function removeActivityReportDocumentAction(id: string): Promise<DeleteState> {
  await getCurrentUser()

  const parsedId = activityReportDocumentIdSchema.safeParse(id)

  return deleteEntity<DeleteState, { code: "not_found" }>({
    actionName: "removeActivityReportDocument",
    events: {
      success: "activity_report_document:removed",
      failure: "activity_report_document:remove_failed",
    },
    successLogFields: { id },
    exists: () => rowExists(prisma.activityReportDocument, { id }),
    destroy: () =>
      parsedId.success ? removeActivityReportDocument(parsedId.data) : Promise.resolve(ok(true)),
    onRefusal: assertNever,
    invalidateCaches: invalidateActivityReportCaches,
    onSuccess: () => ({ ok: true, message: null }),
    onUnknownError: () => ({ ok: false, message: "unknown_error" }),
  })
}
