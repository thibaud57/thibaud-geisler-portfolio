import "server-only"

import type {
  DevCardOrigin,
  DevCardPriority,
  DevCardStatus,
  DevCardType,
  DevPullRequestState,
  DevRunStatus,
  Prisma,
} from "@/generated/prisma/client"
import { cardLaunchOf, isActiveRun, type CardLaunch } from "@/lib/dev/card-runs"
import { compareDevCards } from "@/lib/dev/dev-cards"
import type { FeatureCard } from "@/lib/dev/features"
import { specLinkOf } from "@/lib/dev/produced-specs"
import { isAwaitingMerge, type PullRequestSummary } from "@/lib/dev/pull-requests"
import type { RunTask } from "@/lib/agent-jobs/run-progress"
import { sessionTitleOf } from "@/lib/dev/spec-sessions"
import { parseSubprojectRef } from "@/lib/dev/subproject-ref"
import {
  devCardIdSchema,
  devProjectIdSchema,
  devSpecSessionIdSchema,
  type DevCardId,
  type DevProjectId,
  type DevSpecSessionId,
} from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import { UNSETTLED_DEV_RUN } from "@/server/dev/run-state"

import { devPullRequestSelect, devSpecPullRequestSelect } from "./dev-pull-requests"
import { devSessionTitleSelect } from "./dev-spec-sessions"

export const devCardRunSummarySelect = {
  runId: true,
  type: true,
  status: true,
  failureReason: true,
  quotaResetsAt: true,
} as const satisfies Prisma.DevCardRunSelect

type DevCardRunSummary = Readonly<
  Prisma.DevCardRunGetPayload<{ select: typeof devCardRunSummarySelect }>
>

/** Le dernier run d'une carte, celui qu'elle montre et qui l'engage : un abandonné ne compte plus. */
export const LATEST_DEV_RUN = {
  where: { abandonedAt: null },
  orderBy: { runCreatedAt: "desc" },
} as const satisfies Prisma.DevCardRunFindManyArgs

/** La session de specs d'une carte qui tourne. */
interface DevCardSession {
  readonly id: DevSpecSessionId
  readonly status: DevRunStatus
  readonly title: string
}

export interface DevCardRow {
  readonly id: DevCardId
  readonly number: number
  readonly title: string
  readonly type: DevCardType
  readonly priority: DevCardPriority
  readonly status: DevCardStatus
  readonly origin: DevCardOrigin
  readonly subproject: string | null
  /** La spec et le plan de son sub-project, `null` sans référence ou sans dépôt. */
  readonly specHref: string | null
  readonly planHref: string | null
  readonly sentryIssue: string | null
  readonly notes: string | null
  readonly project: {
    readonly id: DevProjectId
    readonly name: string
    readonly repo: string | null
  }
  readonly run: DevCardRunSummary | null
  /** Liste de session de son run non soldé, `null` tant qu'aucune lecture d'agent-os ne la porte. */
  readonly tasks: readonly RunTask[] | null
  readonly session: DevCardSession | null
  /** L'état de la pull request de la session qui a écrit sa spec, `null` sans elle. */
  readonly specPullRequestState: DevPullRequestState | null
  readonly launch: CardLaunch
  /** La dernière pull request qui porte le travail de la carte. */
  readonly pullRequest: PullRequestSummary | null
  readonly updatedAt: Date
  readonly version: string
}

interface DevCardFilters {
  readonly projectId?: DevProjectId
  readonly status?: DevCardStatus
  readonly type?: DevCardType
  // Tout sauf `FAIT`.
  readonly open?: boolean
}

const devCardSelect = {
  id: true,
  number: true,
  title: true,
  type: true,
  priority: true,
  status: true,
  origin: true,
  subproject: true,
  sentryIssue: true,
  notes: true,
  updatedAt: true,
  project: { select: { id: true, name: true, repo: true, status: true } },
  pullRequest: { select: devPullRequestSelect },
  specSession: { select: { pullRequest: { select: devSpecPullRequestSelect } } },
  runs: { ...LATEST_DEV_RUN, take: 1, select: devCardRunSummarySelect },
  specSessions: {
    where: UNSETTLED_DEV_RUN,
    orderBy: { runCreatedAt: "desc" },
    select: { id: true, status: true, ...devSessionTitleSelect },
  },
} as const satisfies Prisma.DevCardSelect

type DevCardQueryRow = Prisma.DevCardGetPayload<{ select: typeof devCardSelect }>

const featureKeyOf = (projectId: string, subproject: string | null): string | null =>
  subproject === null ? null : `${projectId}/${parseSubprojectRef(subproject).featureSlug}`

// Tâches par identifiant de run : la base ne les garde pas, l'écran les passe depuis sa lecture d'agent-os.
export type TasksByRun = ReadonlyMap<string, readonly RunTask[]>

const NO_TASKS: TasksByRun = new Map()

// Une session en échec ou arrêtée reste à relancer, sans retenir sa carte.
function activeSessionOf(sessions: DevCardQueryRow["specSessions"]): DevCardSession | null {
  const active = sessions.find(isActiveRun)
  if (active === undefined) return null
  const { id, status } = active
  return {
    id: devSpecSessionIdSchema.parse(id),
    status,
    title: sessionTitleOf(active),
  }
}

// Ceux de la pull request de la session qui les a écrits tant qu'elle n'est pas mergée.
function specHrefsOf(
  subproject: string | null,
  repo: string | null,
  pullRequest: Parameters<typeof specLinkOf>[2],
): Pick<DevCardRow, "specHref" | "planHref"> {
  if (subproject === null) return { specHref: null, planHref: null }
  const { specPath, planPath } = parseSubprojectRef(subproject)
  return {
    specHref: specLinkOf(specPath, repo, pullRequest),
    planHref: specLinkOf(planPath, repo, pullRequest),
  }
}

// Le lancement d'une carte se juge sur toute sa feature, cartes que les filtres écartent comprises.
async function toDevCardRows(
  rows: readonly DevCardQueryRow[],
  tasks: TasksByRun = NO_TASKS,
): Promise<DevCardRow[]> {
  const projectIds = rows.flatMap((row) => (row.subproject === null ? [] : [row.project.id]))
  const siblings = await prisma.devCard.findMany({
    where: { projectId: { in: [...new Set(projectIds)] }, subproject: { not: null } },
    select: { projectId: true, subproject: true, status: true },
  })
  const features = Map.groupBy(siblings, (card) => featureKeyOf(card.projectId, card.subproject))

  return rows.map(({ id, project, runs, specSession, specSessions, ...row }) => {
    const session = activeSessionOf(specSessions)
    const specPullRequest = specSession?.pullRequest ?? null
    const { status: projectStatus, ...summary } = project
    return {
      ...row,
      ...specHrefsOf(row.subproject, project.repo, specPullRequest),
      id: devCardIdSchema.parse(id),
      project: { ...summary, id: devProjectIdSchema.parse(project.id) },
      run: runs[0] ?? null,
      tasks: (runs[0] && tasks.get(runs[0].runId)) ?? null,
      session,
      specPullRequestState: specPullRequest?.state ?? null,
      launch: cardLaunchOf(
        {
          ...row,
          repo: project.repo,
          projectStatus,
          session,
          specPending: isAwaitingMerge(specPullRequest),
        },
        features.get(featureKeyOf(project.id, row.subproject)) ?? [],
      ),
      version: recordVersion([row.updatedAt]),
    }
  })
}

export async function findDevCards(
  { projectId, status, type, open }: DevCardFilters = {},
  tasks?: TasksByRun,
): Promise<DevCardRow[]> {
  const rows = await prisma.devCard.findMany({
    where: { projectId, type, status: { equals: status, not: open ? "FAIT" : undefined } },
    select: devCardSelect,
    // Départage les ex æquo du tri : sans lui, deux pages pourraient répéter une carte.
    orderBy: { number: "asc" },
  })
  return (await toDevCardRows(rows, tasks)).toSorted(compareDevCards)
}

/** Les cartes de tous les projets en une lecture, réduites à ce qu'une feature en attend. */
export async function findFeatureCardsByProject(): Promise<
  ReadonlyMap<DevProjectId, readonly FeatureCard[]>
> {
  const rows = await prisma.devCard.findMany({
    select: {
      id: true,
      number: true,
      status: true,
      subproject: true,
      projectId: true,
      specSession: { select: { pullRequest: { select: { state: true } } } },
    },
  })
  return Map.groupBy(
    rows.map(({ id, projectId, specSession, ...row }) => ({
      ...row,
      id: devCardIdSchema.parse(id),
      projectId: devProjectIdSchema.parse(projectId),
      specPullRequestState: specSession?.pullRequest?.state ?? null,
    })),
    ({ projectId }) => projectId,
  )
}

export async function findDevCard(id: DevCardId): Promise<DevCardRow | null> {
  const row = await prisma.devCard.findUnique({ where: { id }, select: devCardSelect })
  if (row === null) return null
  const [card = null] = await toDevCardRows([row])
  return card
}

export async function findDevCardTitle(id: DevCardId): Promise<string | null> {
  const row = await prisma.devCard.findUnique({ where: { id }, select: { title: true } })
  return row?.title ?? null
}

export function countDevCards(projectId: DevProjectId): Promise<number> {
  return prisma.devCard.count({ where: { projectId } })
}

export function countDevCardRuns(cardId: DevCardId): Promise<number> {
  return prisma.devCardRun.count({ where: { cardId } })
}
