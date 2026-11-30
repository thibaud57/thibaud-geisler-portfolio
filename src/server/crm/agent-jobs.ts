import "server-only"

import { ENRICH_COMPANY_JOB } from "@/lib/agent-jobs/jobs"
import { isActiveRunStatus } from "@/lib/agent-os/run-events"
import type { CompanyId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { RunStatus } from "@/generated/agent-os/types.gen"
import { AGENT_OS_TIMEOUT_MS, createRun, getRun } from "@/server/agent-os/client"
import { isRunNotFound, type AgentOsError, type AgentOsResult } from "@/server/agent-os/errors"
import { fail, ok, type DomainResult } from "@/server/result"

import {
  companyExists,
  latestRunIdOf,
  lockCompanyLaunches,
  recordJobRun,
  type JobRunTarget,
} from "./job-runs"

export type LaunchError =
  { code: "company_gone" } | { code: "run_active" } | { code: "agent_os"; error: AgentOsError }

// La transaction tient le verrou pendant la lecture du dernier run puis la création du run, deux appels qui
// peuvent chacun durer `AGENT_OS_TIMEOUT_MS`. Un lancement concurrent attend la fin du premier avant de
// commencer les siens : le délai couvre les deux séquences, sinon il expirerait en attendant le verrou.
const LAUNCH_TRANSACTION_TIMEOUT_MS = 4 * AGENT_OS_TIMEOUT_MS + 5_000

/** Lance l'enrichissement d'une fiche : un seul run actif par fiche, même sous deux lancements simultanés. */
export function launchCompanyEnrichment(
  companyId: CompanyId,
  idempotencyKey: string,
): Promise<DomainResult<{ runId: string }, LaunchError>> {
  const target: JobRunTarget = { kind: "company", companyId }

  return prisma.$transaction(
    async (tx): Promise<DomainResult<{ runId: string }, LaunchError>> => {
      await lockCompanyLaunches(tx, companyId)

      const [exists, previousRunId] = await Promise.all([
        companyExists(companyId, tx),
        latestRunIdOf(ENRICH_COMPANY_JOB, target, tx),
      ])
      if (!exists) return fail({ code: "company_gone" })

      // agent-os ne vérifie aucun run actif par fiche : le garde-fou contre le double lancement est ici.
      const previous = previousRunId === null ? null : await getRun(previousRunId)
      if (previous?.ok === false && !isRunNotFound(previous.error)) {
        return fail({ code: "agent_os", error: previous.error })
      }
      if (previous?.ok === true && isActiveRunStatus(previous.value.status)) {
        return fail({ code: "run_active" })
      }

      const created = await createRun(
        { type: "enrich_company", company_id: companyId },
        idempotencyKey,
      )
      if (!created.ok) return fail({ code: "agent_os", error: created.error })

      // Écrit même pour un run rejoué (`created: false`) : le lancement d'origine a pu échouer avant l'écriture.
      const { run } = created.value
      await recordJobRun({ runId: run.id, job: ENRICH_COMPANY_JOB, target }, tx)
      return ok({ runId: run.id })
    },
    { timeout: LAUNCH_TRANSACTION_TIMEOUT_MS },
  )
}

const olderRunIds = async (parentId: string | null): Promise<AgentOsResult<readonly string[]>> => {
  if (parentId === null) return ok([])

  const parent = await getRun(parentId)
  if (!parent.ok) return isRunNotFound(parent.error) ? ok([]) : parent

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
