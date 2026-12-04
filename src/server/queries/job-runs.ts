import "server-only"

import type { RunStatus } from "@/generated/agent-os/types.gen"
import {
  finalStatusOf,
  runRetentionCutoff,
  RUN_STATUS_OF_FINAL,
  type LastRun,
} from "@/lib/agent-jobs/jobs"
import type { CrmJob, JobRunFinalStatus } from "@/generated/prisma/client"
import { logger } from "@/lib/logger"
import { getRun, type AgentOsRun } from "@/server/agent-os/client"
import { isRunNotFound, type AgentOsResult } from "@/server/agent-os/errors"
import {
  latestRunOf,
  latestRunsByTarget,
  recordFinalStatus,
  type JobRunRef,
  type JobRunTarget,
  type TargetRunRef,
} from "@/server/crm/job-runs"
import { candidateRunTarget, type CandidateRunState } from "@/lib/agent-jobs/sourcing-view"

interface TargetRead {
  readonly targetId: string
  readonly ref: JobRunRef
  readonly result: AgentOsResult<AgentOsRun>
}

const FINISHED_RUN_STATUS = "done" as const satisfies RunStatus

// Un ajout rattaché à son lead (`settleAddLeadRuns`) ou gardé terminé n'est pas relu. Un ajout en échec ou
// arrêté l'est encore : la ligne du candidat à reprendre nomme la cible de son fil, lue dans la requête du run.
const isFinishedAddition = (ref: TargetRunRef): boolean =>
  ref.personId !== null || ref.finalStatus === "DONE"

const lastRunOf = (ref: JobRunRef, run: AgentOsRun): LastRun => ({
  runId: ref.runId,
  status: run.status,
  job: ref.job,
})

// Un run dont l'état final est gardé en base n'est plus lu chez agent-os.
const settledRunOf = (ref: JobRunRef, finalStatus: JobRunFinalStatus): LastRun => ({
  runId: ref.runId,
  status: RUN_STATUS_OF_FINAL[finalStatus],
  job: ref.job,
})

// La lecture d'un run terminé pose son état final : les rendus suivants ne le relisent plus.
async function readRun(runId: string): Promise<AgentOsResult<AgentOsRun>> {
  const result = await getRun(runId)
  const finalStatus = result.ok ? finalStatusOf(result.value.status) : null
  if (finalStatus !== null) await recordFinalStatus(runId, finalStatus)
  return result
}

// agent-os n'a pas de lecture groupée par identifiants : un `getRun` par cible à lire, en parallèle.
const readTargets = (
  refs: readonly (readonly [string, JobRunRef])[],
): Promise<readonly TargetRead[]> =>
  Promise.all(
    refs.map(async ([targetId, ref]) => ({ targetId, ref, result: await readRun(ref.runId) })),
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
  const refs = [...(await latestRunsByTarget(kind, runRetentionCutoff(now)))]
  const reads = await readTargets(refs.filter(([, ref]) => ref.finalStatus === null))
  warnUnavailable(
    kind,
    reads.map((read) => read.result),
  )

  return Object.fromEntries([
    ...refs.flatMap(([targetId, ref]) =>
      ref.finalStatus === null ? [] : [[targetId, settledRunOf(ref, ref.finalStatus)] as const],
    ),
    ...reads.flatMap((read) =>
      read.result.ok ? [[read.targetId, lastRunOf(read.ref, read.result.value)] as const] : [],
    ),
  ])
}

/** Dernier run de chaque entreprise, tous jobs confondus. */
export const findCompanyLastRuns = (now: Date): Promise<Readonly<Record<string, LastRun>>> =>
  lastRunsByTarget("company", now)

/** Dernier run de chaque lead, tous jobs confondus, par identifiant de personne. */
export const findLeadLastRuns = (now: Date): Promise<Readonly<Record<string, LastRun>>> =>
  lastRunsByTarget("person", now)

/** Dernier run d'un job pour une cible : `null` sans run, run purgé ou agent-os injoignable. */
export async function findLastRun(job: CrmJob, target: JobRunTarget): Promise<LastRun | null> {
  const stored = await latestRunOf(job, target)
  if (stored === null) return null

  const ref = { runId: stored.runId, job }
  if (stored.finalStatus !== null) return settledRunOf(ref, stored.finalStatus)

  const result = await readRun(stored.runId)
  warnUnavailable(target.kind, [result])
  return result.ok ? lastRunOf(ref, result.value) : null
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
  const finished = refs.filter(([, ref]) => isFinishedAddition(ref))
  const reads = await readTargets(refs.filter(([, ref]) => !isFinishedAddition(ref)))

  return Object.fromEntries([
    ...finished.map(([targetId, ref]): readonly [string, CandidateRunState] => [
      targetId,
      {
        kind: "run",
        run: { runId: ref.runId, status: FINISHED_RUN_STATUS, job: ref.job },
        target: null,
      },
    ]),
    ...reads.flatMap((read) => {
      const state = candidateStateOf(read)
      return state === null ? [] : [[read.targetId, state] as const]
    }),
  ])
}
