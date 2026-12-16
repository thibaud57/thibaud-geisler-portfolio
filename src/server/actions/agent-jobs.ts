"use server"

import "server-only"

import { revalidatePath } from "next/cache"
import type { z } from "zod"

import type { AnswerIn, Decision, RunStatus, StopOutcomeName } from "@/generated/agent-os/types.gen"
import type { CrmJob } from "@/generated/prisma/client"
import {
  ADMIN_COMPANIES_PATH,
  ADMIN_LEADS_PATH,
  ADMIN_MISSIONS_PATH,
  ADMIN_PROSPECTING_ACTIONS_PATH,
  ADMIN_SOURCING_PATH,
  ADMIN_WEEKLY_REVIEWS_PATH,
} from "@/lib/admin/routes"
import { isMissionJob, JOB_LABELS } from "@/lib/agent-jobs/jobs"
import { assertNever } from "@/lib/assert-never"
import { getCurrentUser } from "@/lib/get-current-user"
import {
  addLeadSchema,
  answerSchema,
  candidateIdsSchema,
  decideSchema,
  followUpMessageSchema,
  followUpSchema,
  idempotencyKeySchema,
  launchLeadSchema,
  launchSchema,
  missionJobSchema,
  pageJobSchema,
  REVIEW_DATE_INVALID_MESSAGE,
  runSchema,
  WEEK_DATE_INVALID_MESSAGE,
  type AddLeadInput,
  type CompanyJob,
} from "@/lib/schemas/agent-job"
import { createActionLogger, type ActionContext } from "@/lib/server-utils"
import { answerRun, decideRun, sendRunMessage, stopRun } from "@/server/agent-os/client"
import type { AgentOsError } from "@/server/agent-os/errors"
import {
  followUpRefusalOf,
  launchJob,
  readRunChain,
  type JobLaunch,
  type LaunchError,
} from "@/server/crm/agent-jobs"
import { jobRunOf, recordJobRun, type JobRunTarget } from "@/server/crm/job-runs"
import {
  keepSourcingCandidates,
  type KeepOutcome,
  type KeepRefusal,
} from "@/server/crm/keep-candidates"
import { revalidateCandidateLists, triageSourcingCandidate } from "@/server/crm/sourcing-candidates"
import { ok } from "@/server/result"

import {
  classifyJobError,
  INVALID_REQUEST_MESSAGE,
  type JobActionResult,
  type KeepFailure,
  type MissionJobInput,
  type PageJobInput,
} from "./agent-jobs.types"

const NO_JOB_RECORD_MESSAGE = "Ce run n'est lié à aucune fiche"
const COMPANY_DELETED_MESSAGE = "Cette entreprise a été supprimée"
const LEAD_DELETED_MESSAGE = "Ce lead a été supprimé"
const MISSION_GONE_MESSAGE = "Cette mission n'existe plus"
const OWN_COMPANY_MESSAGE = "Votre société : son entité légale se saisit à la main"
const OPTED_OUT_MESSAGE = "Ce lead est en opposition : aucun job ne le traite"
const UNREADABLE_CANDIDATE_MESSAGE =
  "Nom ou entreprise illisible pour l'agent : ajoutez-le par « Nouveau lead »"
const ADDITION_RUNNING_MESSAGE = "Ajout déjà en cours"
const ALREADY_KEPT_MESSAGE = "Candidat déjà gardé"
const ALREADY_DROPPED_MESSAGE = "Candidat déjà écarté"
const CANDIDATE_GONE_MESSAGE = "Candidat introuvable"

const runActiveMessage = (job: CrmJob) =>
  `Un run « ${JOB_LABELS[job]} » est déjà en cours pour ${isMissionJob(job) ? "cette mission" : "cette fiche"}`

// Les écrans dont le lancement change une colonne Run, un badge ou la liste des candidats.
const REVALIDATED_PATHS: Readonly<Record<CrmJob, readonly string[]>> = {
  ADD_LEAD: [],
  SOURCE_LEADS: [ADMIN_LEADS_PATH],
  ENRICH_COMPANY: [ADMIN_COMPANIES_PATH],
  QUALIFY_LEAD: [ADMIN_LEADS_PATH],
  PREFILL_LEGAL_ENTITY: [ADMIN_COMPANIES_PATH],
  DAILY_REVIEW: [ADMIN_PROSPECTING_ACTIONS_PATH],
  WEEKLY_REVIEW: [ADMIN_WEEKLY_REVIEWS_PATH],
  MISSION_DAILY_REVIEW: [ADMIN_MISSIONS_PATH],
  MISSION_DAILY_WRAP: [ADMIN_MISSIONS_PATH],
  MISSION_CRA: [ADMIN_MISSIONS_PATH],
}

// Les écrans qui lisent le dernier run d'une cible. Un job de page n'en a pas : sa suite ne change aucune liste.
const FOLLOW_UP_REVALIDATED_PATHS: Readonly<Record<JobRunTarget["kind"], readonly string[]>> = {
  company: [ADMIN_COMPANIES_PATH],
  person: [ADMIN_LEADS_PATH],
  candidate: [ADMIN_SOURCING_PATH],
  mission: [ADMIN_MISSIONS_PATH],
  page: [],
}

const refusal = (message: string): JobActionResult<never> => ({ ok: false, message })
const failure = (error: AgentOsError): JobActionResult<never> => {
  const { message, conflict } = classifyJobError(error)
  return conflict ? { ok: false, message, conflict: true } : { ok: false, message }
}

// Le message d'un texte que le schéma refuse (« Sans guillemet double ») ; une entrée qui n'a pas la forme attendue reste « Demande invalide ».
const fieldMessage = (error: z.ZodError): string => {
  const issue = error.issues[0]
  return issue !== undefined && (issue.code === "custom" || issue.code === "too_small")
    ? issue.message
    : INVALID_REQUEST_MESSAGE
}

const jobOf = async (runId: string) => (await jobRunOf(runId))?.job ?? null

const launchErrorMessage = (error: LaunchError): string => {
  switch (error.code) {
    case "company_gone":
      return COMPANY_DELETED_MESSAGE
    case "own_company":
      return OWN_COMPANY_MESSAGE
    case "lead_gone":
      return LEAD_DELETED_MESSAGE
    case "opted_out":
      return OPTED_OUT_MESSAGE
    case "mission_gone":
      return MISSION_GONE_MESSAGE
    case "run_active":
      return runActiveMessage(error.job)
    case "agent_os":
      return classifyJobError(error.error).message
    default:
      return assertNever(error)
  }
}

const launchRefusal = (error: LaunchError): JobActionResult<never> =>
  error.code === "agent_os" ? failure(error.error) : refusal(launchErrorMessage(error))

const logLaunchRefused = (
  log: ActionContext["log"],
  event: "agent_job:launch_failed" | "agent_job:follow_up_refused",
  job: CrmJob,
  error: LaunchError,
): void => {
  log.warn({ event, job, reason: error.code === "agent_os" ? error.error.code : error.code })
}

async function launch(
  launching: JobLaunch,
  idempotencyKey: string,
  log: ActionContext["log"],
): Promise<JobActionResult<{ runId: string }>> {
  const { job } = launching
  const launched = await launchJob(launching, idempotencyKey)
  if (!launched.ok) {
    logLaunchRefused(log, "agent_job:launch_failed", job, launched.error)
    return launchRefusal(launched.error)
  }

  const { runId, targetKind } = launched.value
  for (const path of REVALIDATED_PATHS[job]) revalidatePath(path, "layout")
  log.info({ event: "agent_job:launched", job, target: targetKind, runId })
  return ok({ runId })
}

export async function launchCompanyJob(
  rawJob: CompanyJob,
  rawCompanyId: string,
  rawIdempotencyKey: string,
): Promise<JobActionResult<{ runId: string }>> {
  await getCurrentUser()

  return createActionLogger("launchCompanyJob", async ({ log }) => {
    const input = launchSchema.safeParse({
      job: rawJob,
      companyId: rawCompanyId,
      idempotencyKey: rawIdempotencyKey,
    })
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const { job, companyId, idempotencyKey } = input.data
    return launch({ job, companyId }, idempotencyKey, log)
  })
}

export async function launchLeadJob(
  rawPersonId: string,
  rawIdempotencyKey: string,
): Promise<JobActionResult<{ runId: string }>> {
  await getCurrentUser()

  return createActionLogger("launchLeadJob", async ({ log }) => {
    const input = launchLeadSchema.safeParse({
      personId: rawPersonId,
      idempotencyKey: rawIdempotencyKey,
    })
    if (!input.success) return refusal(INVALID_REQUEST_MESSAGE)

    const { personId, idempotencyKey } = input.data
    return launch({ job: "QUALIFY_LEAD", personId }, idempotencyKey, log)
  })
}

export async function launchAddLead(
  rawInput: AddLeadInput,
  rawIdempotencyKey: string,
): Promise<JobActionResult<{ runId: string }>> {
  await getCurrentUser()

  return createActionLogger("launchAddLead", async ({ log }) => {
    const lead = addLeadSchema.safeParse(rawInput)
    if (!lead.success) return refusal(fieldMessage(lead.error))
    const key = idempotencyKeySchema.safeParse(rawIdempotencyKey)
    if (!key.success) return refusal(INVALID_REQUEST_MESSAGE)

    return launch({ job: "ADD_LEAD", ...lead.data }, key.data, log)
  })
}

export async function launchPageJob(
  rawInput: PageJobInput,
  rawIdempotencyKey: string,
): Promise<JobActionResult<{ runId: string }>> {
  await getCurrentUser()

  return createActionLogger("launchPageJob", async ({ log }) => {
    const input = pageJobSchema.safeParse(rawInput)
    if (!input.success) {
      const badFriday = input.error.issues.some((issue) => issue.path[0] === "friday")
      return refusal(badFriday ? REVIEW_DATE_INVALID_MESSAGE : INVALID_REQUEST_MESSAGE)
    }
    const key = idempotencyKeySchema.safeParse(rawIdempotencyKey)
    if (!key.success) return refusal(INVALID_REQUEST_MESSAGE)

    return launch(input.data, key.data, log)
  })
}

export async function launchMissionJob(
  rawInput: MissionJobInput,
  rawIdempotencyKey: string,
): Promise<JobActionResult<{ runId: string }>> {
  await getCurrentUser()

  return createActionLogger("launchMissionJob", async ({ log }) => {
    const input = missionJobSchema.safeParse(rawInput)
    if (!input.success) {
      const badDay = input.error.issues.some((issue) => issue.path[0] === "day")
      return refusal(badDay ? WEEK_DATE_INVALID_MESSAGE : INVALID_REQUEST_MESSAGE)
    }
    const key = idempotencyKeySchema.safeParse(rawIdempotencyKey)
    if (!key.success) return refusal(INVALID_REQUEST_MESSAGE)

    return launch(input.data, key.data, log)
  })
}

const keepRefusalMessage = (refusal: KeepRefusal): string => {
  switch (refusal.code) {
    case "candidate_gone":
      return CANDIDATE_GONE_MESSAGE
    case "already_dropped":
      return ALREADY_DROPPED_MESSAGE
    case "already_kept":
      return ALREADY_KEPT_MESSAGE
    case "addition_running":
      return ADDITION_RUNNING_MESSAGE
    case "unreadable":
      return UNREADABLE_CANDIDATE_MESSAGE
    case "read_failed":
    case "quota_exhausted":
      return classifyJobError(refusal.error).message
    case "launch_failed":
      return refusal.error.code === "run_active"
        ? ADDITION_RUNNING_MESSAGE
        : launchErrorMessage(refusal.error)
    default:
      return assertNever(refusal)
  }
}

const keepFailureOf = (outcome: Extract<KeepOutcome, { kind: "refused" }>): KeepFailure => ({
  candidateId: outcome.id,
  companyName: outcome.companyName,
  message: keepRefusalMessage(outcome.refusal),
})

const logKeepOutcome = (log: ActionContext["log"], outcome: KeepOutcome): void => {
  if (outcome.kind === "launched") {
    if (outcome.triage !== null) {
      log.warn({ event: "agent_job:candidate_triage_failed", reason: outcome.triage.code })
    }
  } else if (outcome.refusal.code === "launch_failed") {
    logLaunchRefused(log, "agent_job:launch_failed", "ADD_LEAD", outcome.refusal.error)
  }
}

export async function keepCandidates(
  rawCandidateIds: readonly string[],
  rawClickKey: string,
): Promise<JobActionResult<{ launched: number; failures: readonly KeepFailure[] }>> {
  await getCurrentUser()

  return createActionLogger("keepCandidates", async ({ log }) => {
    const candidateIds = candidateIdsSchema.safeParse(rawCandidateIds)
    const clickKey = idempotencyKeySchema.safeParse(rawClickKey)
    if (!candidateIds.success || !clickKey.success) return refusal(INVALID_REQUEST_MESSAGE)

    const outcomes = await keepSourcingCandidates(candidateIds.data, clickKey.data, new Date())
    for (const outcome of outcomes) logKeepOutcome(log, outcome)

    const launched = outcomes.filter((outcome) => outcome.kind === "launched").length
    const failures = outcomes.flatMap((outcome) =>
      outcome.kind === "launched" ? [] : [keepFailureOf(outcome)],
    )
    revalidateCandidateLists()
    log.info({ event: "agent_job:candidates_kept", launched, failed: failures.length })
    return ok({ launched, failures })
  })
}

export async function dropCandidates(
  rawCandidateIds: readonly string[],
): Promise<JobActionResult<{ dropped: number }>> {
  await getCurrentUser()

  return createActionLogger("dropCandidates", async ({ log }) => {
    const candidateIds = candidateIdsSchema.safeParse(rawCandidateIds)
    if (!candidateIds.success) return refusal(INVALID_REQUEST_MESSAGE)

    // Séquentiel : chaque tri purge les candidats échus dans sa transaction. Un candidat déjà trié ou disparu
    // n'est pas compté, la sélection d'un autre onglet a pu changer.
    const now = new Date()
    const results: boolean[] = []
    for (const id of candidateIds.data) {
      const triaged = await triageSourcingCandidate(id, "ECARTE", now)
      results.push(triaged.ok)
    }
    const dropped = results.filter(Boolean).length

    revalidateCandidateLists()
    log.info({ event: "agent_job:candidates_dropped", dropped })
    return ok({ dropped })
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

    const refused = await followUpRefusalOf(origin)
    if (refused !== null) {
      logLaunchRefused(log, "agent_job:follow_up_refused", origin.job, refused)
      return launchRefusal(refused)
    }

    const sent = await sendRunMessage(runId, message.data, idempotencyKey)
    if (!sent.ok) return failure(sent.error)

    const followUp = sent.value
    await recordJobRun({ runId: followUp.id, job: origin.job, target: origin.target })
    // La suite devient le dernier run de sa cible : la colonne Run ou la ligne du candidat doit la suivre.
    for (const path of FOLLOW_UP_REVALIDATED_PATHS[origin.target.kind]) {
      revalidatePath(path, "layout")
    }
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
