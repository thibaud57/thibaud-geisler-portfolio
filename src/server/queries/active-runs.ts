import "server-only"

import type { ActiveDevRun, ActiveRun } from "@/lib/agent-jobs/active-runs"
import { runStatusOf } from "@/lib/dev/card-runs"
import { progressOf } from "@/lib/dev/run-progress"
import { devCardIdSchema } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { AGENT_OS_TIMEOUT_MS } from "@/server/agent-os/client"
import { syncDevRuns, UNSETTLED_DEV_RUN, type DevRunsReading } from "@/server/dev/dev-runs"
import { fail, ok, type DomainResult } from "@/server/result"

import { devPullRequestSelect, LATEST_DEV_RUN } from "./dev-cards"
import { findActiveJobRuns } from "./job-runs"

// Seul le dernier run d'une carte se relance : un échec qu'un autre run a suivi n'est plus au panneau
async function findPanelDevRuns(tasks: DevRunsReading["tasks"]): Promise<ActiveDevRun[]> {
  const cards = await prisma.devCard.findMany({
    where: { runs: { some: UNSETTLED_DEV_RUN } },
    select: {
      id: true,
      number: true,
      subproject: true,
      project: { select: { name: true, repo: true } },
      pullRequest: { select: devPullRequestSelect },
      runs: {
        ...LATEST_DEV_RUN,
        take: 1,
        select: { runId: true, type: true, status: true, runCreatedAt: true },
      },
    },
  })

  return cards.flatMap(({ id, number, subproject, project, pullRequest, runs: [run] }) => {
    if (run === undefined || run.status === "DONE") return []
    const list = tasks.get(run.runId)
    return [
      {
        kind: "dev",
        runId: run.runId,
        type: run.type,
        status: runStatusOf(run.status),
        createdAt: run.runCreatedAt,
        card: {
          id: devCardIdSchema.parse(id),
          number,
          projectName: project.name,
          repo: project.repo,
          subproject,
          pullRequest,
        },
        progress: list ? progressOf(list) : null,
      },
    ]
  })
}

/**
 * Jobs et runs de dev du panneau, les runs de dev recopiés au passage. `agent_os_unavailable` dès que l'état
 * d'un run suivi manque, d'un côté comme de l'autre : le panneau garde alors son dernier état entier.
 */
export async function findActiveRuns(
  now: Date,
): Promise<DomainResult<readonly ActiveRun[], { code: "agent_os_unavailable" }>> {
  const [jobs, dev] = await Promise.all([
    findActiveJobRuns(now),
    // Aucun écran n'attend cette lecture : elle prend le délai d'un appel ordinaire, comme celle des jobs
    syncDevRuns(AGENT_OS_TIMEOUT_MS),
  ])
  const devRuns = await findPanelDevRuns(dev.tasks)
  // Sans run suivi, le panneau est vide avec ou sans agent-os : rien à signaler au navigateur
  if (!jobs.ok || (dev.stale && devRuns.length > 0)) return fail({ code: "agent_os_unavailable" })

  return ok([...jobs.value.map((run) => ({ kind: "job" as const, ...run })), ...devRuns])
}
