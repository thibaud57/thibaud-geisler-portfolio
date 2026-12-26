import "server-only"

import {
  panelAuditRuns,
  panelSessions,
  type ActiveAuditRun,
  type ActiveCardRun,
  type ActiveRun,
  type ActiveSessionRun,
} from "@/lib/agent-jobs/active-runs"
import { auditKindOf } from "@/lib/dev/audits"
import { runStatusOf } from "@/lib/dev/card-runs"
import { progressOf } from "@/lib/agent-jobs/run-progress"
import { sessionTitleOf } from "@/lib/dev/spec-sessions"
import {
  devAuditIdSchema,
  devCardIdSchema,
  devProjectIdSchema,
  devSpecSessionIdSchema,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { AGENT_OS_TIMEOUT_MS } from "@/server/agent-os/client"
import { syncDevRuns, type DevRunsReading } from "@/server/dev/dev-runs"
import { UNSETTLED_DEV_RUN } from "@/server/dev/run-state"
import { fail, ok, type DomainResult } from "@/server/result"

import { LATEST_DEV_RUN } from "./dev-cards"
import { devPullRequestSelect } from "./dev-pull-requests"
import { devSessionTitleSelect } from "./dev-spec-sessions"
import { findActiveJobRuns } from "./job-runs"

const panelProgressOf = (tasks: DevRunsReading["tasks"], runId: string) => {
  const list = tasks.get(runId)
  return list ? progressOf(list) : null
}

// Seul le dernier run d'une carte se relance : un échec qu'un autre run a suivi n'est plus au panneau
async function findPanelCardRuns(tasks: DevRunsReading["tasks"]): Promise<ActiveCardRun[]> {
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
        progress: panelProgressOf(tasks, run.runId),
      },
    ]
  })
}

async function findPanelAuditRuns(tasks: DevRunsReading["tasks"]): Promise<ActiveAuditRun[]> {
  // Les audits terminés sont lus aussi : le plus récent d'un projet écarte les échecs de son type
  const audits = await prisma.devAudit.findMany({
    where: { project: { audits: { some: { status: { not: "DONE" } } } } },
    select: {
      id: true,
      runId: true,
      site: true,
      status: true,
      runCreatedAt: true,
      project: { select: { id: true, name: true } },
    },
  })

  return panelAuditRuns(
    audits.map(({ id, runId, site, status, runCreatedAt, project }) => ({
      kind: "dev",
      type: "AUDIT",
      runId,
      status: runStatusOf(status),
      createdAt: runCreatedAt,
      audit: {
        id: devAuditIdSchema.parse(id),
        kind: auditKindOf({ site }),
        projectId: devProjectIdSchema.parse(project.id),
        projectName: project.name,
      },
      progress: panelProgressOf(tasks, runId),
    })),
  )
}

async function findPanelSessionRuns(tasks: DevRunsReading["tasks"]): Promise<ActiveSessionRun[]> {
  // Les sessions terminées et soldées sont lues aussi : la plus récente d'une cible écarte les échecs précédents
  const rows = await prisma.devSpecSession.findMany({
    where: { project: { specSessions: { some: UNSETTLED_DEV_RUN } } },
    select: {
      id: true,
      runId: true,
      projectId: true,
      status: true,
      runCreatedAt: true,
      abandonedAt: true,
      project: { select: { name: true } },
      ...devSessionTitleSelect,
    },
  })
  const sessions = panelSessions(
    rows.map((row) => ({ ...row, status: runStatusOf(row.status), createdAt: row.runCreatedAt })),
  )

  return sessions.map((session) => ({
    kind: "dev",
    type: "SPEC_SESSION",
    runId: session.runId,
    status: session.status,
    createdAt: session.createdAt,
    session: {
      id: devSpecSessionIdSchema.parse(session.id),
      type: session.type,
      title: sessionTitleOf(session),
      projectName: session.project.name,
    },
    progress: panelProgressOf(tasks, session.runId),
  }))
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
  const devRuns = (
    await Promise.all([
      findPanelCardRuns(dev.tasks),
      findPanelAuditRuns(dev.tasks),
      findPanelSessionRuns(dev.tasks),
    ])
  ).flat()
  // Sans run suivi, le panneau est vide avec ou sans agent-os : rien à signaler au navigateur
  if (!jobs.ok || (dev.stale && devRuns.length > 0)) return fail({ code: "agent_os_unavailable" })

  return ok([...jobs.value.map((run) => ({ kind: "job" as const, ...run })), ...devRuns])
}
