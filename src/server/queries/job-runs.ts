import "server-only"

import type { RunStatus } from "@/generated/agent-os/types.gen"
import type { CrmJob } from "@/generated/prisma/client"
import { logger } from "@/lib/logger"
import { getRun } from "@/server/agent-os/client"
import { isRunNotFound } from "@/server/agent-os/errors"
import { latestCompanyRunIds } from "@/server/crm/job-runs"

export interface LastRun {
  readonly runId: string
  readonly status: RunStatus
}

// Sans `use cache`, comme les autres lectures admin. agent-os n'a pas de lecture groupée par identifiants :
// un `getRun` par entreprise ayant un run, en parallèle. Un échec autre qu'un run purgé laisse la fiche sans état
// et ne produit qu'un `warn` par appel (jamais un par entreprise).
export async function findCompanyLastRuns(job: CrmJob): Promise<Readonly<Record<string, LastRun>>> {
  const runIds = await latestCompanyRunIds(job)
  const reads = await Promise.all(
    [...runIds].map(async ([companyId, runId]) => ({
      companyId,
      runId,
      result: await getRun(runId),
    })),
  )

  const failed = reads.filter((read) => !read.result.ok && !isRunNotFound(read.result.error)).length
  if (failed > 0) {
    logger.warn({ event: "agent_job:last_runs_unavailable", job, failed, total: reads.length })
  }

  return Object.fromEntries(
    reads.flatMap((read) =>
      read.result.ok
        ? [[read.companyId, { runId: read.runId, status: read.result.value.status }] as const]
        : [],
    ),
  )
}
