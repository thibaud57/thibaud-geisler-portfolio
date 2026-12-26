"use server"

import "server-only"

import { z } from "zod"

import type { ErrorCode } from "@/generated/agent-os/types.gen"
import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { DEV_PROJECT_GONE_TOAST, DEV_SPEC_SESSION_GONE_TOAST } from "@/lib/admin/toasts"
import { assertNever } from "@/lib/assert-never"
import {
  DEV_CARD_NO_REPO_MESSAGE,
  DEV_SPEC_SESSION_CHANGED_MESSAGE,
  devCardBusyMessage,
} from "@/lib/dev/run-refusals"
import { SESSION_CLOSED_INPUT_TEXTS } from "@/lib/dev/spec-sessions"
import { getCurrentUser } from "@/lib/get-current-user"
import { devSpecSessionIdSchema, type DevSpecSessionId } from "@/lib/ids"
import {
  followUpMessageSchema,
  followUpEnvelopeSchema,
  idempotencyKeySchema,
} from "@/lib/schemas/agent-job"
import { specSessionInputSchema } from "@/lib/schemas/dev-spec-session"
import {
  createActionLogger,
  stringField,
  stringValues,
  type ActionContext,
} from "@/lib/server-utils"
import type { AgentOsError } from "@/server/agent-os/errors"
import type { CardIdleError } from "@/server/dev/card-idle"
import {
  abandonSpecSession,
  launchSpecSession,
  requestFollowUp,
  retrySpecSession,
  type FollowUpError,
  type SpecSessionLaunchError,
} from "@/server/dev/spec-sessions"
import { ok, type DomainResult, type NotFound } from "@/server/result"

import {
  devRunFailure,
  devRunRefusalLogFields,
  refusal,
  type JobFailure,
} from "./_support/job-results"
import type { ActionEvents } from "./_support/shared"
import { INVALID_REQUEST_MESSAGE } from "./agent-jobs.types"
import type {
  SpecSessionAbandonResult,
  SpecSessionFollowUpResult,
  SpecSessionFormState,
  SpecSessionRunResult,
} from "./dev-spec-sessions.types"

// Les refus qu'une session dit en parlant de ses documents, les autres se lisent comme ceux d'un run de dev.
const SESSION_REFUSAL_MESSAGES: Readonly<Partial<Record<ErrorCode | "unknown", string>>> = {
  branch_busy: "Une session travaille déjà sur ces documents",
  pull_request_closed: SESSION_CLOSED_INPUT_TEXTS.pullRequestClosed,
  // D'une session terminée seule : le domaine rend `relaunch_only` pour les autres.
  not_retouchable: DEV_SPEC_SESSION_CHANGED_MESSAGE,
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
      return onForm(devCardBusyMessage(error.by))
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

function sessionRefusalOf(error: NotFound | CardIdleError): JobFailure {
  switch (error.code) {
    case "not_found":
      return refusal(DEV_SPEC_SESSION_GONE_TOAST)
    case "card_busy":
      return refusal(devCardBusyMessage(error.by))
    case "agent_os":
      return sessionFailure(error.error)
    default:
      return assertNever(error)
  }
}

function followUpRefusalOf(
  error: FollowUpError,
): Extract<SpecSessionFollowUpResult, { ok: false }> {
  switch (error.code) {
    case "pull_request_closed":
      return refusal(SESSION_CLOSED_INPUT_TEXTS.pullRequestClosed)
    // Le message a pu partir, une lecture l'ayant enregistré entre-temps : l'écran se relit.
    case "input_closed":
      return { ...refusal(DEV_SPEC_SESSION_CHANGED_MESSAGE), conflict: true }
    case "relaunch_only":
      return { ...refusal(SESSION_CLOSED_INPUT_TEXTS.relaunchOnly), relaunchOnly: true }
    case "not_found":
    case "card_busy":
    case "agent_os":
      return sessionRefusalOf(error)
    default:
      return assertNever(error)
  }
}

interface SessionCall<TDone, TError extends { code: string }, TRefusal> {
  readonly events: ActionEvents
  readonly run: (id: DevSpecSessionId) => Promise<DomainResult<TDone, TError>>
  readonly refusalOf: (error: TError) => TRefusal
}

// Ces refus disent que la page montre une session dépassée : elle se relit.
const STALE_SCREEN_REASONS: ReadonlySet<string> = new Set([
  "not_found",
  "input_closed",
  "pull_request_closed",
  // `relaunch_only` est le `not_retouchable` d'une session en échec ou arrêtée.
  "relaunch_only",
  "not_retouchable",
  "state_changed",
])

async function actOnSession<
  TDone extends object,
  TError extends Parameters<typeof devRunRefusalLogFields>[0],
  TRefusal,
>(
  log: ActionContext["log"],
  id: DevSpecSessionId,
  { events, run, refusalOf }: SessionCall<TDone, TError, TRefusal>,
): Promise<{ ok: true; value: TDone } | TRefusal> {
  const done = await run(id)
  if (!done.ok) {
    const fields = devRunRefusalLogFields(done.error)
    log.warn({ event: events.failure, id, ...fields })
    if (STALE_SCREEN_REASONS.has(fields.reason)) revalidateAdminPages()
    return refusalOf(done.error)
  }

  revalidateAdminPages()
  log.info({ event: events.success, id, ...done.value })
  return ok(done.value)
}

export async function retrySpecSessionAction(id: string): Promise<SpecSessionRunResult> {
  await getCurrentUser()

  return createActionLogger("retrySpecSession", async ({ log }) => {
    const parsedId = devSpecSessionIdSchema.safeParse(id)
    if (!parsedId.success) return refusal(INVALID_REQUEST_MESSAGE)

    return actOnSession(log, parsedId.data, {
      events: { success: "dev_spec_session:retried", failure: "dev_spec_session:retry_failed" },
      run: retrySpecSession,
      refusalOf: sessionRefusalOf,
    })
  })
}

export async function requestFollowUpAction(
  id: string,
  message: string,
  idempotencyKey: string,
  attachmentIds: string[],
): Promise<SpecSessionFollowUpResult> {
  await getCurrentUser()

  return createActionLogger("requestFollowUp", async ({ log }) => {
    const parsedId = devSpecSessionIdSchema.safeParse(id)
    const envelope = followUpEnvelopeSchema.safeParse({
      idempotencyKey,
      attachments: attachmentIds,
    })
    if (!parsedId.success || !envelope.success) return refusal(INVALID_REQUEST_MESSAGE)
    const text = followUpMessageSchema.safeParse(message)
    if (!text.success) return refusal(text.error.issues[0]?.message ?? INVALID_REQUEST_MESSAGE)

    return actOnSession(log, parsedId.data, {
      events: {
        success: "dev_spec_session:follow_up_requested",
        failure: "dev_spec_session:follow_up_failed",
      },
      run: (sessionId) =>
        requestFollowUp(
          sessionId,
          text.data,
          envelope.data.idempotencyKey,
          envelope.data.attachments,
        ),
      refusalOf: followUpRefusalOf,
    })
  })
}

export async function abandonSpecSessionAction(id: string): Promise<SpecSessionAbandonResult> {
  await getCurrentUser()

  return createActionLogger("abandonSpecSession", async ({ log }) => {
    const parsedId = devSpecSessionIdSchema.safeParse(id)
    if (!parsedId.success) return refusal(INVALID_REQUEST_MESSAGE)

    return actOnSession(log, parsedId.data, {
      events: {
        success: "dev_spec_session:abandoned",
        failure: "dev_spec_session:abandon_failed",
      },
      run: abandonSpecSession,
      refusalOf: sessionRefusalOf,
    })
  })
}
