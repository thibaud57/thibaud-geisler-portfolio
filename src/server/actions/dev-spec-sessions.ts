"use server"

import "server-only"

import { z } from "zod"

import type { ErrorCode } from "@/generated/agent-os/types.gen"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { DEV_PROJECT_GONE_TOAST, DEV_SPEC_SESSION_GONE_TOAST } from "@/lib/admin/toasts"
import { assertNever } from "@/lib/assert-never"
import { DEV_CARD_NO_REPO_MESSAGE } from "@/lib/dev/run-refusals"
import { getCurrentUser } from "@/lib/get-current-user"
import { devSpecSessionIdSchema } from "@/lib/ids"
import { idempotencyKeySchema } from "@/lib/schemas/agent-job"
import { specSessionInputSchema } from "@/lib/schemas/dev-spec-session"
import { createActionLogger, stringField, stringValues } from "@/lib/server-utils"
import type { AgentOsError } from "@/server/agent-os/errors"
import {
  launchSpecSession,
  retrySpecSession,
  type CardSessionError,
  type SpecSessionLaunchError,
} from "@/server/dev/spec-sessions"
import { ok, type NotFound } from "@/server/result"

import {
  devRunFailure,
  devRunRefusalLogFields,
  refusal,
  type JobFailure,
} from "./_support/job-results"
import { INVALID_REQUEST_MESSAGE } from "./agent-jobs.types"
import type { SpecSessionFormState, SpecSessionRunResult } from "./dev-spec-sessions.types"

const CARD_BUSY_MESSAGE = "Une session travaille déjà sur cette carte"

// Les refus qu'une session dit en parlant de ses documents, les autres se lisent comme ceux d'un run de dev.
const SESSION_REFUSAL_MESSAGES: Readonly<Partial<Record<ErrorCode | "unknown", string>>> = {
  branch_busy: "Une session travaille déjà sur ces documents",
  pull_request_open:
    "Une session a déjà produit ces documents : reprenez-la, ou mergez sa pull request",
  branch_exists:
    "La branche de ces documents existe déjà : reprenez sa session, ou supprimez la branche si sa pull request est close",
}

const sessionFailure = (error: AgentOsError): JobFailure => {
  const own = error.code === "rejected" ? SESSION_REFUSAL_MESSAGES[error.reason] : undefined
  return own === undefined ? devRunFailure(error) : refusal(own)
}

type Refused = Pick<Extract<SpecSessionFormState, { ok: false }>, "errors" | "message">

const onForm = (message: string): Refused => ({ errors: { form: [message] }, message: null })
const onProject = (message: string): Refused => ({
  errors: { projectId: [message] },
  message: null,
})

function launchRefusalOf(error: SpecSessionLaunchError): Refused {
  switch (error.code) {
    case "project_not_found":
      return onProject(DEV_PROJECT_GONE_TOAST)
    case "no_repo":
      return onProject(DEV_CARD_NO_REPO_MESSAGE)
    case "card_busy":
      return onForm(CARD_BUSY_MESSAGE)
    case "agent_os": {
      const { message, reason } = sessionFailure(error.error)
      return reason === "attachment_unavailable"
        ? { errors: { attachmentIds: [message] }, message: reason }
        : onForm(message)
    }
    default:
      return assertNever(error)
  }
}

// La saisie telle qu'envoyée : un refus la rend entière.
const valuesOf = (formData: FormData) => ({
  type: stringField(formData, "type"),
  projectId: stringField(formData, "projectId"),
  feature: stringField(formData, "feature"),
  newFeature: stringField(formData, "newFeature"),
  document: stringField(formData, "document"),
  title: stringField(formData, "title"),
  instructions: stringField(formData, "instructions"),
  cardId: stringField(formData, "cardId"),
  attachmentIds: stringValues(formData, "attachmentIds"),
  attachmentNames: stringValues(formData, "attachmentNames"),
  urls: stringValues(formData, "urls"),
  urlDraft: stringField(formData, "urlDraft"),
})

export async function launchSpecSessionAction(
  _prevState: SpecSessionFormState,
  formData: FormData,
): Promise<SpecSessionFormState> {
  await getCurrentUser()

  return createActionLogger("launchSpecSession", async ({ log }): Promise<SpecSessionFormState> => {
    const values = valuesOf(formData)
    const refused = (outcome: Refused): SpecSessionFormState => ({
      ok: false,
      values,
      ...outcome,
    })

    const input = specSessionInputSchema.safeParse(values)
    if (!input.success) {
      return refused({ errors: z.flattenError(input.error).fieldErrors, message: null })
    }
    const key = idempotencyKeySchema.safeParse(stringField(formData, "idempotencyKey"))
    if (!key.success) return refused(onForm(INVALID_REQUEST_MESSAGE))

    const { projectId, type } = input.data
    const launched = await launchSpecSession(input.data, key.data)
    if (!launched.ok) {
      const { error } = launched
      // Ni titre ni consigne : ce que le propriétaire écrit reste hors des logs.
      log.warn({
        event: "dev_spec_session:launch_failed",
        projectId,
        type,
        ...devRunRefusalLogFields(error),
      })
      if (error.code === "project_not_found") revalidateAdminPages()
      return refused(launchRefusalOf(error))
    }

    revalidateAdminPages()
    log.info({ event: "dev_spec_session:launched", projectId, type, ...launched.value })
    return { ok: true, errors: {}, message: null, id: launched.value.id }
  })
}

function retryRefusalOf(error: NotFound | CardSessionError): JobFailure {
  switch (error.code) {
    case "not_found":
      return refusal(DEV_SPEC_SESSION_GONE_TOAST)
    case "card_busy":
      return refusal(CARD_BUSY_MESSAGE)
    case "agent_os":
      return sessionFailure(error.error)
    default:
      return assertNever(error)
  }
}

export async function retrySpecSessionAction(id: string): Promise<SpecSessionRunResult> {
  await getCurrentUser()

  return createActionLogger("retrySpecSession", async ({ log }) => {
    const parsedId = devSpecSessionIdSchema.safeParse(id)
    if (!parsedId.success) return refusal(INVALID_REQUEST_MESSAGE)
    const sessionId = parsedId.data

    const retried = await retrySpecSession(sessionId)
    if (!retried.ok) {
      const { error } = retried
      log.warn({
        event: "dev_spec_session:retry_failed",
        id: sessionId,
        ...devRunRefusalLogFields(error),
      })
      if (error.code === "not_found") revalidateAdminPages()
      return retryRefusalOf(error)
    }

    revalidateAdminPages()
    log.info({ event: "dev_spec_session:retried", id: sessionId, ...retried.value })
    return ok(retried.value)
  })
}
