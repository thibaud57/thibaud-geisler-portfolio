import "server-only"

import type { RunCreate, RunStatus } from "@/generated/agent-os/types.gen"
import type { CrmJob, Prisma } from "@/generated/prisma/client"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import { assertNever } from "@/lib/assert-never"
import type { CompanyId, OpportunityId, PersonId, SourcingCandidateId } from "@/lib/ids"
import type { CompanyJob } from "@/lib/schemas/agent-job"
import { prisma } from "@/lib/prisma"
import { AGENT_OS_TIMEOUT_MS, createRun, getRun } from "@/server/agent-os/client"
import type { AgentOsError, AgentOsResult } from "@/server/agent-os/errors"
import { getRunIfKept } from "@/server/agent-os/read-run"
import { findMissionJobFacts } from "@/server/missions/mission-jobs"
import { fail, ok, type DomainResult } from "@/server/result"

import { findCompanyJobFacts } from "./companies"
import {
  latestRunIdOf,
  latestRunOfTarget,
  lockLaunches,
  recordJobRun,
  type JobRunRef,
  type JobRunTarget,
} from "./job-runs"
import { findLeadJobFacts } from "./leads"

export type LaunchError =
  | { code: "company_gone" }
  | { code: "own_company" }
  | { code: "lead_gone" }
  | { code: "opted_out" }
  | { code: "mission_gone" }
  | { code: "run_active"; job: CrmJob }
  | { code: "agent_os"; error: AgentOsError }

export type JobLaunch =
  | { job: CompanyJob; companyId: CompanyId }
  | { job: "QUALIFY_LEAD"; personId: PersonId }
  | { job: "ADD_LEAD"; company: string; name: string | null; candidateId?: SourcingCandidateId }
  | { job: "SOURCE_LEADS" | "DAILY_REVIEW" }
  | { job: "WEEKLY_REVIEW"; friday: string }
  | { job: "MISSION_DAILY_REVIEW" | "MISSION_DAILY_WRAP"; opportunityId: OpportunityId }
  /** `day` : le lundi de la semaine, en date ISO. */
  | { job: "MISSION_CRA"; opportunityId: OpportunityId; day: string }

interface LaunchPlan {
  job: CrmJob
  request: RunCreate["request"]
  target: JobRunTarget
  /** La cible dont les lancements se sérialisent ; `null` : pas de fiche, aucune garde (un ajout sans candidat). */
  lockScope: string | null
}

// Un ajout de candidat se suit depuis la vue Sourcing et se garde comme une fiche (deux Garder concurrents ne
// lancent qu'un run) ; celui de « Nouveau lead » n'a pas de fiche.
const addLeadScope = (
  candidateId: SourcingCandidateId | undefined,
): Pick<LaunchPlan, "target" | "lockScope"> =>
  candidateId === undefined
    ? { target: { kind: "page" }, lockScope: null }
    : { target: { kind: "candidate", candidateId }, lockScope: `candidate:${candidateId}` }

const planOf = (launch: JobLaunch): LaunchPlan => {
  switch (launch.job) {
    case "ENRICH_COMPANY":
      return {
        job: launch.job,
        request: { type: "enrich_company", company_id: launch.companyId },
        target: { kind: "company", companyId: launch.companyId },
        lockScope: `company:${launch.companyId}`,
      }
    case "PREFILL_LEGAL_ENTITY":
      return {
        job: launch.job,
        request: { type: "prefill_legal_entity", company_id: launch.companyId },
        target: { kind: "company", companyId: launch.companyId },
        lockScope: `company:${launch.companyId}`,
      }
    case "QUALIFY_LEAD":
      return {
        job: launch.job,
        request: { type: "qualify_lead", lead_id: launch.personId },
        target: { kind: "person", personId: launch.personId },
        lockScope: `person:${launch.personId}`,
      }
    case "ADD_LEAD":
      return {
        job: launch.job,
        // `name` est omis quand il manque : le contrat d'agent-os le refuse vide.
        request:
          launch.name === null
            ? { type: "add_lead", company: launch.company }
            : { type: "add_lead", company: launch.company, name: launch.name },
        ...addLeadScope(launch.candidateId),
      }
    case "SOURCE_LEADS":
      return {
        job: launch.job,
        request: { type: "source_leads" },
        target: { kind: "page" },
        lockScope: `page:${launch.job}`,
      }
    case "DAILY_REVIEW":
      return {
        job: launch.job,
        request: { type: "daily_review" },
        target: { kind: "page" },
        lockScope: `page:${launch.job}`,
      }
    case "WEEKLY_REVIEW":
      return {
        job: launch.job,
        request: { type: "weekly_review", friday: launch.friday },
        target: { kind: "page" },
        lockScope: `page:${launch.job}`,
      }
    case "MISSION_DAILY_REVIEW":
      return {
        job: launch.job,
        request: { type: "mission_daily_review", opportunity_id: launch.opportunityId },
        ...missionScope(launch.opportunityId),
      }
    case "MISSION_DAILY_WRAP":
      return {
        job: launch.job,
        request: { type: "mission_daily_wrap", opportunity_id: launch.opportunityId },
        ...missionScope(launch.opportunityId),
      }
    case "MISSION_CRA":
      return {
        job: launch.job,
        request: { type: "mission_cra", opportunity_id: launch.opportunityId, day: launch.day },
        ...missionScope(launch.opportunityId),
      }
    default:
      return assertNever(launch)
  }
}

// Une mission se garde comme une fiche : ses trois jobs écrivent dans les mêmes chantiers et le même CRA.
const missionScope = (opportunityId: OpportunityId): Pick<LaunchPlan, "target" | "lockScope"> => ({
  target: { kind: "mission", opportunityId },
  lockScope: `mission:${opportunityId}`,
})

const missionRefusalOf = async (
  opportunityId: OpportunityId,
  db: Prisma.TransactionClient,
): Promise<LaunchError | null> =>
  (await findMissionJobFacts(opportunityId, db)) === null ? { code: "mission_gone" } : null

// Ce que les faits de la fiche, lus sous le verrou, interdisent.
async function refusalOf(
  launch: JobLaunch,
  db: Prisma.TransactionClient,
): Promise<LaunchError | null> {
  switch (launch.job) {
    case "ENRICH_COMPANY":
    case "PREFILL_LEGAL_ENTITY": {
      const facts = await findCompanyJobFacts(launch.companyId, db)
      if (facts === null) return { code: "company_gone" }
      return launch.job === "PREFILL_LEGAL_ENTITY" && facts.ownCompany
        ? { code: "own_company" }
        : null
    }
    case "QUALIFY_LEAD": {
      const facts = await findLeadJobFacts(launch.personId, db)
      if (facts === null) return { code: "lead_gone" }
      return facts.optedOut ? { code: "opted_out" } : null
    }
    case "MISSION_DAILY_REVIEW":
    case "MISSION_DAILY_WRAP":
    case "MISSION_CRA":
      return missionRefusalOf(launch.opportunityId, db)
    case "ADD_LEAD":
    case "SOURCE_LEADS":
    case "DAILY_REVIEW":
    case "WEEKLY_REVIEW":
      return null
    default:
      return assertNever(launch)
  }
}

// Une fiche garde son dernier run tous jobs confondus, un job de page le sien.
const previousRunOf = async (
  { job, target }: Pick<LaunchPlan, "job" | "target">,
  db: Prisma.TransactionClient,
): Promise<JobRunRef | null> => {
  if (target.kind !== "page") return latestRunOfTarget(target, db)

  const runId = await latestRunIdOf(job, target, db)
  return runId === null ? null : { runId, job }
}

// agent-os ne vérifie aucun run actif par fiche : le garde-fou contre le double lancement est ici.
// Un run purgé ne garde rien ; toute autre erreur d'agent-os interdit de trancher.
async function activeRunOf(previous: JobRunRef | null): Promise<AgentOsResult<JobRunRef | null>> {
  if (previous === null) return ok(null)

  const state = await getRunIfKept(previous.runId)
  if (!state.ok) return state
  return ok(state.value !== null && isActiveRunStatus(state.value.status) ? previous : null)
}

export interface FollowUpOrigin {
  readonly job: CrmJob
  readonly target: JobRunTarget
}

// Les jobs dont le lancement lit la fiche : leur suite relit les mêmes faits.
const relaunchOf = ({ job, target }: FollowUpOrigin): JobLaunch | null => {
  if (target.kind === "company" && (job === "ENRICH_COMPANY" || job === "PREFILL_LEGAL_ENTITY")) {
    return { job, companyId: target.companyId }
  }
  if (target.kind === "person" && job === "QUALIFY_LEAD") return { job, personId: target.personId }
  return null
}

/**
 * Ce qui interdit de demander une suite à un run : la fiche a pu changer depuis son lancement (opposition,
 * suppression) et sa cible porter un autre run actif. Sans le verrou du lancement : une suite ne se demande
 * que depuis le fil d'un run terminé.
 */
export async function followUpRefusalOf(origin: FollowUpOrigin): Promise<LaunchError | null> {
  const gone =
    origin.target.kind === "mission"
      ? await missionRefusalOf(origin.target.opportunityId, prisma)
      : null
  if (gone !== null) return gone

  const relaunch = relaunchOf(origin)
  const refusal = relaunch === null ? null : await refusalOf(relaunch, prisma)
  if (refusal !== null) return refusal
  // Un ajout sans fiche n'a aucune garde, comme à son lancement.
  if (origin.job === "ADD_LEAD" && origin.target.kind === "page") return null

  const active = await activeRunOf(await previousRunOf(origin, prisma))
  if (!active.ok) return { code: "agent_os", error: active.error }
  return active.value === null ? null : { code: "run_active", job: active.value.job }
}

export interface LaunchedJob {
  runId: string
  /** La cible que le journal nomme, jamais un identifiant ni un nom. */
  targetKind: JobRunTarget["kind"]
}

async function createAndRecord(
  { job, request, target }: LaunchPlan,
  idempotencyKey: string,
  db: Prisma.TransactionClient,
): Promise<DomainResult<LaunchedJob, LaunchError>> {
  const created = await createRun(request, idempotencyKey)
  if (!created.ok) return fail({ code: "agent_os", error: created.error })

  // Écrit même pour un run rejoué (`created: false`) : le lancement d'origine a pu échouer avant l'écriture.
  const { run } = created.value
  await recordJobRun({ runId: run.id, job, target }, db)
  return ok({ runId: run.id, targetKind: target.kind })
}

// La transaction tient le verrou pendant la lecture du dernier run puis la création du run, deux appels qui
// peuvent chacun durer `AGENT_OS_TIMEOUT_MS`. Un lancement concurrent attend la fin du premier avant de
// commencer les siens : le délai couvre les deux séquences, sinon il expirerait en attendant le verrou.
const LAUNCH_TRANSACTION_TIMEOUT_MS = 4 * AGENT_OS_TIMEOUT_MS + 5_000

/** Lance un job : un seul run actif par fiche, par mission ou par job de page, même sous deux lancements simultanés. */
export function launchJob(
  launch: JobLaunch,
  idempotencyKey: string,
): Promise<DomainResult<LaunchedJob, LaunchError>> {
  const plan = planOf(launch)
  const { lockScope } = plan
  if (lockScope === null) return createAndRecord(plan, idempotencyKey, prisma)

  return prisma.$transaction(
    async (tx): Promise<DomainResult<LaunchedJob, LaunchError>> => {
      await lockLaunches(tx, lockScope)

      const refusal = await refusalOf(launch, tx)
      if (refusal !== null) return fail(refusal)

      const active = await activeRunOf(await previousRunOf(plan, tx))
      if (!active.ok) return fail({ code: "agent_os", error: active.error })
      if (active.value !== null) return fail({ code: "run_active", job: active.value.job })

      return createAndRecord(plan, idempotencyKey, tx)
    },
    { timeout: LAUNCH_TRANSACTION_TIMEOUT_MS },
  )
}

const olderRunIds = async (parentId: string | null): Promise<AgentOsResult<readonly string[]>> => {
  if (parentId === null) return ok([])

  const parent = await getRunIfKept(parentId)
  if (!parent.ok) return parent
  if (parent.value === null) return ok([])

  const older = await olderRunIds(parent.value.parent_run_id)
  return older.ok ? ok([...older.value, parent.value.id]) : older
}

export interface RunChain {
  runIds: readonly string[]
  status: RunStatus
  quotaResetsAt: string | null
}

/** Les runs d'une chaîne de suites, du plus ancien lisible au run demandé, et l'état de ce dernier. */
export async function readRunChain(runId: string): Promise<AgentOsResult<RunChain>> {
  const latest = await getRun(runId)
  if (!latest.ok) return latest

  const older = await olderRunIds(latest.value.parent_run_id)
  if (!older.ok) return older

  return ok({
    runIds: [...older.value, latest.value.id],
    status: latest.value.status,
    quotaResetsAt: latest.value.quota_resets_at,
  })
}
