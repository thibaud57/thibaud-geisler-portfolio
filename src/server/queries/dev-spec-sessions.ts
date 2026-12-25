import "server-only"

import type { DevRunStatus, DevSpecSessionType, Prisma } from "@/generated/prisma/client"
import { isActiveRun } from "@/lib/dev/card-runs"
import { sessionTitleOf } from "@/lib/dev/spec-sessions"
import { parseSubprojectRef } from "@/lib/dev/subproject-ref"
import {
  devProjectIdSchema,
  devSpecSessionIdSchema,
  type DevProjectId,
  type DevSpecSessionId,
} from "@/lib/ids"
import { logger } from "@/lib/logger"
import { prisma } from "@/lib/prisma"
import type { DevProjectFeature } from "@/lib/schemas/dev-spec-session"
import { listFeatures } from "@/server/agent-os/client"
import { agentOsErrorLogFields } from "@/server/agent-os/errors"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

/** Ce que la liste et le fil savent d'une session. */
export interface SpecSessionRow {
  readonly id: DevSpecSessionId
  readonly runId: string
  readonly project: { readonly id: DevProjectId; readonly name: string }
  readonly type: DevSpecSessionType
  readonly feature: string
  /** Ce que la session produit. */
  readonly title: string
  readonly status: DevRunStatus
  /** Mise à jour chez agent-os, pas l'écriture de l'app. */
  readonly updatedAt: Date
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

const specSessionSelect = {
  id: true,
  runId: true,
  status: true,
  abandonedAt: true,
  runCreatedAt: true,
  runUpdatedAt: true,
  project: { select: { id: true, name: true } },
  ...devSessionTitleSelect,
} as const satisfies Prisma.DevSpecSessionSelect

// Soldée avant sa fin (purgée, abandonnée ailleurs), son dernier état connu ne bougera plus : elle est interrompue.
const shownStatusOf = (status: DevRunStatus, abandonedAt: Date | null): DevRunStatus =>
  abandonedAt !== null && isActiveRun({ status }) ? "INTERRUPTED" : status

const toSpecSessionRow = (
  row: Prisma.DevSpecSessionGetPayload<{ select: typeof specSessionSelect }>,
): SpecSessionRow => ({
  id: devSpecSessionIdSchema.parse(row.id),
  runId: row.runId,
  project: { id: devProjectIdSchema.parse(row.project.id), name: row.project.name },
  type: row.type,
  feature: row.feature,
  title: sessionTitleOf(row),
  status: shownStatusOf(row.status, row.abandonedAt),
  updatedAt: row.runUpdatedAt,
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
      last: last
        ? { at: last.runCreatedAt, type: last.type, projectName: last.project.name }
        : null,
    },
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
