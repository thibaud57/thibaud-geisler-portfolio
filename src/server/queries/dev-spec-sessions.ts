import "server-only"

import type {
  DevCardStatus,
  DevRunStatus,
  DevSpecSessionType,
  Prisma,
} from "@/generated/prisma/client"
import { isActiveRun } from "@/lib/dev/card-runs"
import { specLinkOf } from "@/lib/dev/produced-specs"
import type { PullRequestSummary } from "@/lib/dev/pull-requests"
import { pullRequestsToReview, sessionTitleOf } from "@/lib/dev/spec-sessions"
import { parseSubprojectRef } from "@/lib/dev/subproject-ref"
import {
  devCardIdSchema,
  devProjectIdSchema,
  devSpecSessionIdSchema,
  type DevCardId,
  type DevProjectId,
  type DevSpecSessionId,
} from "@/lib/ids"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import type { DevProjectFeature } from "@/lib/schemas/dev-spec-session"
import { listFeatures } from "@/server/agent-os/client"
import { agentOsErrorLogFields } from "@/server/agent-os/errors"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { devPullRequestSelect, devSpecPullRequestSelect } from "./dev-pull-requests"

/** Ce que la liste sait d'une session. */
export interface SpecSessionRow {
  readonly id: DevSpecSessionId
  readonly project: { readonly id: DevProjectId; readonly name: string }
  readonly type: DevSpecSessionType
  readonly feature: string
  /** Ce que la session produit. */
  readonly title: string
  readonly status: DevRunStatus
  /** Mise à jour chez agent-os, pas l'écriture de l'app. */
  readonly updatedAt: Date
  readonly pullRequest: PullRequestSummary | null
  /** Les cartes dont elle a écrit la spec. */
  readonly cardCount: number
}

export interface SpecSessionCard {
  readonly id: DevCardId
  readonly number: number
  readonly title: string
  readonly status: DevCardStatus
  /** `null` : ni pull request ni dépôt sur le projet. */
  readonly specHref: string | null
}

/** Ce que la page d'une session montre, hors de son échange. */
export interface SpecSessionView {
  readonly id: DevSpecSessionId
  readonly type: DevSpecSessionType
  readonly title: string
  readonly feature: string
  readonly project: { readonly name: string }
  readonly instructions: string | null
  readonly sourceNames: readonly string[]
  readonly status: DevRunStatus
  /** La session entière est abandonnée ou soldée : un tour abandonné seul la rend à son état terminé. */
  readonly abandoned: boolean
  /** Son lancement chez agent-os. */
  readonly createdAt: Date
  /** Dernière mise à jour de son run chez agent-os. */
  readonly runUpdatedAt: Date
  /** Le run du dernier tour non abandonné, d'où se lit l'échange. */
  readonly runId: string
  /** Le dernier tour en suit un autre qui tient : l'abandonner rend la session à son état terminé. */
  readonly retouch: boolean
  readonly pullRequest: PullRequestSummary | null
  /** Dans l'ordre des sub-projects. */
  readonly cards: readonly SpecSessionCard[]
}

export interface SpecSessionIndicators {
  readonly waiting: number
  readonly last: {
    readonly at: Date
    readonly type: DevSpecSessionType
    readonly projectName: string
  } | null
  /** En file ou en cours : une session qui attend une réponse est comptée à part. */
  readonly running: number
  /** Pull requests ouvertes, une seule fois chacune quel que soit le nombre de ses sessions. */
  readonly toReview: number
}

export interface DevSpecSessionList {
  /** La dernière créée chez agent-os d'abord. */
  readonly sessions: readonly SpecSessionRow[]
  readonly indicators: SpecSessionIndicators
}

/** Ce que `sessionTitleOf` lit d'une session. */
export const devSessionTitleSelect = {
  type: true,
  feature: true,
  document: true,
  title: true,
  slug: true,
} as const satisfies Prisma.DevSpecSessionSelect

// Une carte dont la référence est effacée ne porte plus de spec.
const SPEC_CARDS = { subproject: { not: null } } as const satisfies Prisma.DevCardWhereInput

const specSessionSelect = {
  id: true,
  status: true,
  abandonedAt: true,
  runCreatedAt: true,
  runUpdatedAt: true,
  project: { select: { id: true, name: true } },
  pullRequest: { select: devPullRequestSelect },
  _count: { select: { specCards: { where: SPEC_CARDS } } },
  ...devSessionTitleSelect,
} as const satisfies Prisma.DevSpecSessionSelect

const specSessionViewSelect = {
  id: true,
  runId: true,
  status: true,
  abandonedAt: true,
  runCreatedAt: true,
  runUpdatedAt: true,
  instructions: true,
  sourceNames: true,
  project: { select: { name: true, repo: true } },
  pullRequest: { select: devSpecPullRequestSelect },
  // Deux suffisent à dire qu'un tour en précède un autre
  turns: { where: { abandonedAt: null }, select: { id: true }, take: 2 },
  specCards: {
    where: SPEC_CARDS,
    orderBy: { subproject: "asc" },
    select: { id: true, number: true, title: true, status: true, subproject: true },
  },
  ...devSessionTitleSelect,
} as const satisfies Prisma.DevSpecSessionSelect

// Soldée avant sa fin (purgée, abandonnée ailleurs), son dernier état connu ne bougera plus : elle est interrompue.
const shownStatusOf = (status: DevRunStatus, abandonedAt: Date | null): DevRunStatus =>
  abandonedAt !== null && isActiveRun({ status }) ? "INTERRUPTED" : status

const toSpecSessionRow = (
  row: Prisma.DevSpecSessionGetPayload<{ select: typeof specSessionSelect }>,
): SpecSessionRow => ({
  id: devSpecSessionIdSchema.parse(row.id),
  project: { id: devProjectIdSchema.parse(row.project.id), name: row.project.name },
  type: row.type,
  feature: row.feature,
  title: sessionTitleOf(row),
  status: shownStatusOf(row.status, row.abandonedAt),
  updatedAt: row.runUpdatedAt,
  pullRequest: row.pullRequest,
  cardCount: row._count.specCards,
})

export async function findDevSpecSessions(): Promise<DevSpecSessionList> {
  const rows = await prisma.devSpecSession.findMany({
    select: specSessionSelect,
    orderBy: { runCreatedAt: "desc" },
  })
  const sessions = rows.map(toSpecSessionRow)
  const [last] = rows

  return {
    sessions,
    indicators: {
      waiting: sessions.filter(({ status }) => status === "WAITING").length,
      running: sessions.filter(({ status }) => status === "QUEUED" || status === "RUNNING").length,
      toReview: pullRequestsToReview(sessions),
      last: last
        ? { at: last.runCreatedAt, type: last.type, projectName: last.project.name }
        : null,
    },
  }
}

export async function findDevSpecSessionRunId(id: DevSpecSessionId): Promise<string | null> {
  const row = await prisma.devSpecSession.findUnique({ where: { id }, select: { runId: true } })
  return row?.runId ?? null
}

export async function findDevSpecSession(id: DevSpecSessionId): Promise<SpecSessionView | null> {
  const row = await prisma.devSpecSession.findUnique({
    where: { id },
    select: specSessionViewSelect,
  })
  if (row === null) return null

  const { project, pullRequest, specCards } = row
  return {
    id: devSpecSessionIdSchema.parse(row.id),
    type: row.type,
    title: sessionTitleOf(row),
    feature: row.feature,
    project: { name: project.name },
    instructions: row.instructions,
    sourceNames: row.sourceNames,
    status: shownStatusOf(row.status, row.abandonedAt),
    abandoned: row.abandonedAt !== null,
    createdAt: row.runCreatedAt,
    runUpdatedAt: row.runUpdatedAt,
    runId: row.runId,
    retouch: row.turns.length > 1,
    pullRequest: pullRequest && {
      number: pullRequest.number,
      url: pullRequest.url,
      state: pullRequest.state,
    },
    cards: specCards.flatMap(({ subproject, ...card }) =>
      // Le filtre de la lecture l'exclut déjà, le type de Prisma ne le sait pas.
      subproject === null
        ? []
        : {
            ...card,
            id: devCardIdSchema.parse(card.id),
            specHref: specLinkOf(
              parseSubprojectRef(subproject).specPath,
              project.repo,
              pullRequest,
            ),
          },
    ),
  }
}

export type DevProjectFeaturesError = NotFound | { code: "no_brainstorm" } | { code: "unavailable" }

/** Les features de la BRAINSTORM du dépôt d'un projet, chacune disant si le projet a des cartes sur elle. */
export async function findDevProjectFeatures(
  projectId: DevProjectId,
): Promise<DomainResult<readonly DevProjectFeature[], DevProjectFeaturesError>> {
  const project = await prisma.devProject.findUnique({
    where: { id: projectId },
    select: { repo: true, cards: { select: { subproject: true } } },
  })
  if (!project?.repo) return fail({ code: "not_found" })

  const listed = await listFeatures(project.repo)
  if (!listed.ok) {
    const { error } = listed
    if (error.code === "rejected" && error.reason === "brainstorm_not_found") {
      return fail({ code: "no_brainstorm" })
    }
    logger.warn({ event: "dev_spec_session:features_unread", ...agentOsErrorLogFields(error) })
    return fail({ code: "unavailable" })
  }

  const carded = new Set(
    project.cards.flatMap(({ subproject }) =>
      subproject === null ? [] : [parseSubprojectRef(subproject).featureSlug],
    ),
  )
  return ok(
    listed.value.map(({ title, section, slug }) => ({
      title,
      section,
      hasCards: carded.has(slug),
    })),
  )
}

export function countDevSpecSessions(projectId: DevProjectId): Promise<number> {
  return prisma.devSpecSession.count({ where: { projectId } })
}
