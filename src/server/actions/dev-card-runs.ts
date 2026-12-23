"use server"

import "server-only"

import type { z } from "zod"

import { revalidateAdminPages } from "@/lib/admin/revalidate"
import { DEV_CARD_GONE_TOAST } from "@/lib/admin/toasts"
import { assertNever } from "@/lib/assert-never"
import {
  DEV_CARD_CHANGED_MESSAGE,
  DEV_CARD_NO_REPO_MESSAGE,
  DEV_RUN_CHANGED_MESSAGE,
  devRunRefusalMessage,
} from "@/lib/dev/run-refusals"
import { getCurrentUser } from "@/lib/get-current-user"
import type { DevCardId } from "@/lib/ids"
import { devCardRunLaunchSchema, devCardRunSchema } from "@/lib/schemas/dev-card-run"
import { createActionLogger } from "@/lib/server-utils"
import { agentOsErrorLogFields } from "@/server/agent-os/errors"
import {
  abandonCardRun,
  launchCardRun,
  retryCardRun,
  type CardRunError,
} from "@/server/dev/card-runs"
import { ok, type DomainResult } from "@/server/result"

import { failure, refusal } from "./_support/job-results"
import type { ActionEvents } from "./_support/shared"
import { INVALID_REQUEST_MESSAGE, type JobActionResult } from "./agent-jobs.types"
import type { DevCardAbandonResult, DevCardRunResult } from "./dev-card-runs.types"

const refusalOf = (error: CardRunError, nothingMessage: string): JobActionResult<never> => {
  switch (error.code) {
    case "not_found":
      return refusal(DEV_CARD_GONE_TOAST)
    case "blocked":
      return refusal(DEV_CARD_NO_REPO_MESSAGE)
    case "nothing_to_launch":
      return refusal(nothingMessage)
    case "agent_os": {
      const own = error.error.code === "rejected" ? devRunRefusalMessage(error.error.reason) : null
      return own === null ? failure(error.error) : refusal(own)
    }
    default:
      return assertNever(error)
  }
}

// `reason` : le motif précis d'un refus d'agent-os, que `code` (« rejected ») ne dit pas.
const logFieldsOf = (error: CardRunError) => {
  if (error.code !== "agent_os") return { reason: error.code }
  const reason = error.error.code === "rejected" ? error.error.reason : error.error.code
  return { ...agentOsErrorLogFields(error.error), reason }
}

interface CardRunCall<TInput, TDone> {
  readonly actionName: string
  readonly events: ActionEvents
  readonly schema: z.ZodType<TInput>
  // Ce que dit un domaine qui n'a plus rien à faire : la carte a changé pour un lancement, le run sinon.
  readonly nothingMessage: string
  readonly run: (input: TInput) => Promise<DomainResult<TDone, CardRunError>>
}

function actOnCardRun<TInput extends { cardId: DevCardId }, TDone extends { runId: string }>(
  { actionName, events, schema, nothingMessage, run }: CardRunCall<TInput, TDone>,
  rawInput: unknown,
): Promise<JobActionResult<TDone>> {
  return createActionLogger(actionName, async ({ log }) => {
    const input = schema.safeParse(rawInput)
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const { cardId } = input.data
    const done = await run(input.data)
    if (!done.ok) {
      log.warn({ event: events.failure, cardId, ...logFieldsOf(done.error) })
      if (done.error.code === "not_found") revalidateAdminPages()
      return refusalOf(done.error, nothingMessage)
    }

    revalidateAdminPages()
    log.info({ event: events.success, cardId, runId: done.value.runId })
    return ok(done.value)
  })
}

export async function launchDevCardRun(
  cardId: string,
  idempotencyKey: string,
): Promise<DevCardRunResult> {
  await getCurrentUser()

  return actOnCardRun(
    {
      actionName: "launchDevCardRun",
      events: { success: "dev_card_run:launched", failure: "dev_card_run:launch_failed" },
      schema: devCardRunLaunchSchema,
      nothingMessage: DEV_CARD_CHANGED_MESSAGE,
      run: (input) => launchCardRun(input.cardId, input.idempotencyKey),
    },
    { cardId, idempotencyKey },
  )
}

export async function retryDevCardRun(cardId: string): Promise<DevCardRunResult> {
  await getCurrentUser()

  return actOnCardRun(
    {
      actionName: "retryDevCardRun",
      events: { success: "dev_card_run:retried", failure: "dev_card_run:retry_failed" },
      schema: devCardRunSchema,
      nothingMessage: DEV_RUN_CHANGED_MESSAGE,
      run: (input) => retryCardRun(input.cardId),
    },
    { cardId },
  )
}

export async function abandonDevCardRun(cardId: string): Promise<DevCardAbandonResult> {
  await getCurrentUser()

  return actOnCardRun(
    {
      actionName: "abandonDevCardRun",
      events: { success: "dev_card_run:abandoned", failure: "dev_card_run:abandon_failed" },
      schema: devCardRunSchema,
      nothingMessage: DEV_RUN_CHANGED_MESSAGE,
      run: (input) => abandonCardRun(input.cardId),
    },
    { cardId },
  )
}
