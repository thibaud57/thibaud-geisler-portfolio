import "server-only"

import type { RunStatus } from "@/generated/agent-os/types.gen"
import { runRetentionCutoff, type LastRun } from "@/lib/agent-jobs/jobs"
import type { CrmJob } from "@/generated/prisma/client"
import { logger } from "@/lib/logger"
import { getRun, type AgentOsRun } from "@/server/agent-os/client"
import { isRunNotFound, type AgentOsResult } from "@/server/agent-os/errors"
import {
  latestRunIdOf,
  latestRunsByTarget,
  type JobRunRef,
  type JobRunTarget,
} from "@/server/crm/job-runs"
import { candidateRunTarget, type CandidateRunState } from "@/lib/agent-jobs/sourcing-view"

interface TargetRead {
  readonly targetId: string
  readonly ref: JobRunRef
  readonly result: AgentOsResult<AgentOsRun>
}

// `settleAddLeadRuns` ne rattache un ajout à son lead qu'une fois le run terminé.
const ATTACHED_RUN_STATUS = "done" as const satisfies RunStatus

const lastRunOf = (ref: JobRunRef, run: AgentOsRun): LastRun => ({
  runId: ref.runId,
  status: run.status,
  job: ref.job,
})

// agent-os n'a pas de lecture groupée par identifiants : un `getRun` par cible ayant un run, en parallèle.
const readTargets = (refs: ReadonlyMap<string, JobRunRef>): Promise<readonly TargetRead[]> =>
  Promise.all(
    [...refs].map(async ([targetId, ref]) => ({ targetId, ref, result: await getRun(ref.runId) })),
  )

// Un run purgé est un état attendu : seul un échec d'une autre nature est signalé, une fois par lecture.
const warnUnavailable = (
  target: JobRunTarget["kind"],
  results: readonly AgentOsResult<AgentOsRun>[],
): void => {
  const failed = results.filter((result) => !result.ok && !isRunNotFound(result.error)).length
  if (failed > 0) {
    logger.warn({ event: "agent_job:last_runs_unavailable", target, failed, total: results.length })
  }
}

// Sans `use cache`, comme les autres lectures admin. Un échec autre qu'un run purgé laisse la cible sans état.
// Seuls les runs de moins de la rétention sont lus : un plus ancien est purgé par agent-os.
async function lastRunsByTarget(
  kind: "company" | "person",
  now: Date,
): Promise<Readonly<Record<string, LastRun>>> {
  const reads = await readTargets(await latestRunsByTarget(kind, runRetentionCutoff(now)))
  warnUnavailable(
    kind,
    reads.map((read) => read.result),
  )

  return Object.fromEntries(
    reads.flatMap((read) =>
      read.result.ok ? [[read.targetId, lastRunOf(read.ref, read.result.value)] as const] : [],
    ),
  )
}

/** Dernier run de chaque entreprise, tous jobs confondus. */
export const findCompanyLastRuns = (now: Date): Promise<Readonly<Record<string, LastRun>>> =>
  lastRunsByTarget("company", now)

/** Dernier run de chaque lead, tous jobs confondus, par identifiant de personne. */
export const findLeadLastRuns = (now: Date): Promise<Readonly<Record<string, LastRun>>> =>
  lastRunsByTarget("person", now)

/** Dernier run d'un job pour une cible : `null` sans run, run purgé ou agent-os injoignable. */
export async function findLastRun(job: CrmJob, target: JobRunTarget): Promise<LastRun | null> {
  const runId = await latestRunIdOf(job, target)
  if (runId === null) return null

  const result = await getRun(runId)
  warnUnavailable(target.kind, [result])
  return result.ok ? lastRunOf({ runId, job }, result.value) : null
}

// `unknown` : agent-os n'a pas pu relire le run ; un run purgé est absent, comme un candidat sans run.
const candidateStateOf = (read: TargetRead): CandidateRunState | null =>
  read.result.ok
    ? {
        kind: "run",
        run: lastRunOf(read.ref, read.result.value),
        target: candidateRunTarget(read.result.value.request),
      }
    : isRunNotFound(read.result.error)
      ? null
      : { kind: "unknown" }

/** Dernier run de chaque candidat, parmi ceux de moins de la rétention des runs (au-delà, agent-os les a purgés). */
export async function findCandidateRuns(
  now: Date,
): Promise<Readonly<Record<string, CandidateRunState>>> {
  const refs = [...(await latestRunsByTarget("candidate", runRetentionCutoff(now)))]
  // Un ajout rattaché à son lead est terminé : son état n'est pas relu.
  const attached = refs.filter(([, ref]) => ref.personId !== null)
  const reads = await readTargets(new Map(refs.filter(([, ref]) => ref.personId === null)))

  return Object.fromEntries([
    ...attached.map(([targetId, ref]): readonly [string, CandidateRunState] => [
      targetId,
      {
        kind: "run",
        run: { runId: ref.runId, status: ATTACHED_RUN_STATUS, job: ref.job },
        target: null,
      },
    ]),
    ...reads.flatMap((read) => {
      const state = candidateStateOf(read)
      return state === null ? [] : [[read.targetId, state] as const]
    }),
  ])
}
