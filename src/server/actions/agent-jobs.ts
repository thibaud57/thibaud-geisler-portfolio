"use server"

import "server-only"

import { revalidatePath } from "next/cache"

import type { AnswerIn, Decision, RunStatus, StopOutcomeName } from "@/generated/agent-os/types.gen"
import { ADMIN_COMPANIES_PATH } from "@/lib/admin/routes"
import { ENRICH_COMPANY_JOB } from "@/lib/agent-jobs/jobs"
import { assertNever } from "@/lib/assert-never"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  answerSchema,
  decideSchema,
  followUpMessageSchema,
  followUpSchema,
  launchSchema,
  runSchema,
} from "@/lib/schemas/agent-job"
import { createActionLogger } from "@/lib/server-utils"
import { answerRun, decideRun, sendRunMessage, stopRun } from "@/server/agent-os/client"
import type { AgentOsError } from "@/server/agent-os/errors"
import { launchCompanyEnrichment, readRunChain, type LaunchError } from "@/server/crm/agent-jobs"
import { jobRunOf, recordJobRun } from "@/server/crm/job-runs"
import { ok } from "@/server/result"

import { classifyJobError, type JobActionResult } from "./agent-jobs.types"

const INVALID_REQUEST_MESSAGE = "Demande invalide"
const RUN_ACTIVE_MESSAGE = "Un run est déjà en cours pour cette fiche"
const NO_JOB_RECORD_MESSAGE = "Ce run n'est lié à aucune fiche"
const COMPANY_GONE_MESSAGE = "Cette entreprise n'existe plus"

const refusal = (message: string): JobActionResult<never> => ({ ok: false, message })
const failure = (error: AgentOsError): JobActionResult<never> => {
  const { message, conflict } = classifyJobError(error)
  return conflict ? { ok: false, message, conflict: true } : { ok: false, message }
}

const jobOf = async (runId: string) => (await jobRunOf(runId))?.job ?? null

const launchRefusal = (error: LaunchError): JobActionResult<never> => {
  switch (error.code) {
    case "company_gone":
      return refusal(COMPANY_GONE_MESSAGE)
    case "run_active":
      return refusal(RUN_ACTIVE_MESSAGE)
    case "agent_os":
      return failure(error.error)
    default:
      return assertNever(error)
  }
}

export async function launchCompanyJob(
  rawCompanyId: string,
  rawIdempotencyKey: string,
): Promise<JobActionResult<{ runId: string }>> {
  await getCurrentUser()

  return createActionLogger("launchCompanyJob", async ({ log }) => {
    const input = launchSchema.safeParse({
      companyId: rawCompanyId,
      idempotencyKey: rawIdempotencyKey,
    })
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const launched = await launchCompanyEnrichment(input.data.companyId, input.data.idempotencyKey)
    if (!launched.ok) {
      const { error } = launched
      log.warn({
        event: "agent_job:launch_failed",
        job: ENRICH_COMPANY_JOB,
        reason: error.code === "agent_os" ? error.error.code : error.code,
      })
      return launchRefusal(error)
    }

    const { runId } = launched.value
    revalidatePath(ADMIN_COMPANIES_PATH, "layout")
    log.info({ event: "agent_job:launched", job: ENRICH_COMPANY_JOB, runId })
    return ok({ runId })
  })
}

export async function answerJobRun(
  rawRunId: string,
  rawAnswers: AnswerIn["answers"],
): Promise<JobActionResult<null>> {
  await getCurrentUser()

  return createActionLogger("answerJobRun", async ({ log }) => {
    const input = answerSchema.safeParse({ runId: rawRunId, answers: rawAnswers })
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const { runId, answers } = input.data
    const [answered, job] = await Promise.all([answerRun(runId, answers), jobOf(runId)])
    if (!answered.ok) return failure(answered.error)

    log.info({ event: "agent_job:answered", job, runId })
    return ok(null)
  })
}

export async function decideJobRun(
  rawRunId: string,
  rawApprovalId: string,
  rawDecision: Decision,
): Promise<JobActionResult<null>> {
  await getCurrentUser()

  return createActionLogger("decideJobRun", async ({ log }) => {
    const input = decideSchema.safeParse({
      runId: rawRunId,
      approvalId: rawApprovalId,
      decision: rawDecision,
    })
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const { runId, approvalId, decision } = input.data
    const [decided, job] = await Promise.all([decideRun(runId, approvalId, decision), jobOf(runId)])
    if (!decided.ok) return failure(decided.error)

    log.info({ event: "agent_job:decided", job, runId, decision })
    return ok(null)
  })
}

export async function stopJobRun(
  rawRunId: string,
): Promise<JobActionResult<{ outcome: StopOutcomeName }>> {
  await getCurrentUser()

  return createActionLogger("stopJobRun", async ({ log }) => {
    const input = runSchema.safeParse({ runId: rawRunId })
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const { runId } = input.data
    const [stopped, job] = await Promise.all([stopRun(runId), jobOf(runId)])
    if (!stopped.ok) return failure(stopped.error)

    const { outcome } = stopped.value
    log.info({ event: "agent_job:stopped", job, runId, outcome })
    return ok({ outcome })
  })
}

export async function followUpJobRun(
  rawRunId: string,
  rawMessage: string,
  rawIdempotencyKey: string,
): Promise<JobActionResult<{ runId: string }>> {
  await getCurrentUser()

  return createActionLogger("followUpJobRun", async ({ log }) => {
    const input = followUpSchema.safeParse({ runId: rawRunId, idempotencyKey: rawIdempotencyKey })
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const message = followUpMessageSchema.safeParse(rawMessage)
    if (!message.success)
      return refusal(message.error.issues[0]?.message ?? INVALID_REQUEST_MESSAGE)

    const { runId, idempotencyKey } = input.data
    const origin = await jobRunOf(runId)
    if (origin === null) return refusal(NO_JOB_RECORD_MESSAGE)

    const sent = await sendRunMessage(runId, message.data, idempotencyKey)
    if (!sent.ok) return failure(sent.error)

    const followUp = sent.value
    await recordJobRun({ runId: followUp.id, job: origin.job, target: origin.target })
    // La suite devient le dernier run de la fiche : la colonne Run de la liste doit la suivre.
    if (origin.target.kind === "company") revalidatePath(ADMIN_COMPANIES_PATH, "layout")
    log.info({ event: "agent_job:followed_up", job: origin.job, runId: followUp.id })
    return ok({ runId: followUp.id })
  })
}

export async function readJobRunChain(rawRunId: string): Promise<
  JobActionResult<{
    runIds: readonly string[]
    status: RunStatus
    quotaResetsAt: string | null
  }>
> {
  await getCurrentUser()

  return createActionLogger("readJobRunChain", async () => {
    const input = runSchema.safeParse({ runId: rawRunId })
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const chain = await readRunChain(input.data.runId)
    return chain.ok ? ok(chain.value) : failure(chain.error)
  })
}
