import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { DEV_PROJECT_DETAILS_TEMPLATE } from "@/lib/dev/details-template"
import { devProjectIdSchema, type DevProjectId, type ProjectId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import type { StaleError } from "@/lib/record-version"
import type { DevProjectInput } from "@/lib/schemas/dev-project"
import { isPrismaError, violatedConstraint } from "@/lib/server-utils"
import {
  resolveDetailsSection,
  type DetailsSection,
  type DetailsSectionError,
} from "@/server/crm/details-section"
import { checkRowVersion, lockRow } from "@/server/record-version"
import { fail, ok, type DomainResult, type NotFound } from "@/server/result"

import { resolveRepo, sameRepo, type RepoError } from "./repos"

type PublicProjectError =
  | { code: "public_project_not_found" }
  | { code: "public_project_client" }
  | { code: "public_project_taken" }

export type DevProjectWriteError =
  NotFound | StaleError | RepoError | { code: "repo_taken" } | PublicProjectError

interface DevProjectWritten {
  id: DevProjectId
}

// `devProjectId` absent : création, tout lien existant est celui d'un autre projet.
async function publicProjectError(
  tx: Prisma.TransactionClient,
  ids: readonly ProjectId[],
  devProjectId?: DevProjectId,
): Promise<PublicProjectError | null> {
  const projects = await tx.project.findMany({
    where: { id: { in: [...ids] } },
    select: { type: true, devProjectLink: { select: { devProjectId: true } } },
  })
  if (projects.length < ids.length) return { code: "public_project_not_found" }
  if (projects.some(({ type }) => type === "CLIENT")) return { code: "public_project_client" }
  const taken = projects.some(
    ({ devProjectLink }) => devProjectLink !== null && devProjectLink.devProjectId !== devProjectId,
  )
  return taken ? { code: "public_project_taken" } : null
}

const linksOf = (ids: readonly ProjectId[]) => ids.map((projectId) => ({ projectId }))

// Une écriture concurrente passée entre le contrôle et l'écriture reçoit le même refus que le contrôle.
function raceError(err: unknown): { code: "repo_taken" } | PublicProjectError | null {
  const constraint = violatedConstraint(err)
  if (isPrismaError(err, "P2002") && constraint?.includes("repo")) return { code: "repo_taken" }
  if (isPrismaError(err, "P2002") && constraint?.includes("DevProjectPublicProject")) {
    return { code: "public_project_taken" }
  }
  if (isPrismaError(err, "P2003") && constraint?.includes("projectId")) {
    return { code: "public_project_not_found" }
  }
  return null
}

async function refusingRaces<R>(
  write: () => Promise<R>,
): Promise<R | DomainResult<never, { code: "repo_taken" } | PublicProjectError>> {
  try {
    return await write()
  } catch (err) {
    const error = raceError(err)
    if (error) return fail(error)
    throw err
  }
}

export async function createDevProject(
  input: DevProjectInput,
): Promise<DomainResult<DevProjectWritten, DevProjectWriteError>> {
  const { publicProjectIds, ...fields } = input
  const resolved = fields.repo === null ? null : await resolveRepo(fields.repo)
  if (resolved && !resolved.ok) return resolved
  const repo = resolved?.value ?? null

  return refusingRaces(() =>
    prisma.$transaction(
      async (tx): Promise<DomainResult<DevProjectWritten, DevProjectWriteError>> => {
        if (repo !== null && (await tx.devProject.count({ where: { repo: sameRepo(repo) } })) > 0) {
          return fail({ code: "repo_taken" })
        }
        const refused = await publicProjectError(tx, publicProjectIds)
        if (refused) return fail(refused)

        const row = await tx.devProject.create({
          data: {
            ...fields,
            repo,
            details: fields.details ?? DEV_PROJECT_DETAILS_TEMPLATE,
            publicProjects: { createMany: { data: linksOf(publicProjectIds) } },
          },
          select: { id: true },
        })
        return ok({ id: devProjectIdSchema.parse(row.id) })
      },
    ),
  )
}

// Interrogé hors transaction, pour ne pas tenir le verrou pendant un appel réseau. `null` : dépôt absent ou retiré.
// Un dépôt inchangé, à la casse près, garde son nom enregistré.
async function resolveRepoChange(id: DevProjectId, repo: string | null | undefined) {
  if (repo === null || repo === undefined) return null
  const stored = await prisma.devProject.findUnique({ where: { id }, select: { repo: true } })
  return stored?.repo?.toLowerCase() === repo.toLowerCase() ? ok(stored.repo) : resolveRepo(repo)
}

// Un champ absent reste inchangé. `section` remplace une section du bilan et l'emporte sur `patch.details`.
export async function updateDevProject(
  id: DevProjectId,
  patch: Partial<DevProjectInput>,
  options: { section?: DetailsSection; expectedVersion?: string } = {},
): Promise<DomainResult<DevProjectWritten, DevProjectWriteError | DetailsSectionError>> {
  const { publicProjectIds, ...fields } = patch
  const { section, expectedVersion } = options
  const resolvedRepo = await resolveRepoChange(id, fields.repo)

  return refusingRaces(() =>
    prisma.$transaction(
      async (
        tx,
      ): Promise<DomainResult<DevProjectWritten, DevProjectWriteError | DetailsSectionError>> => {
        await lockRow(tx, "DevProject", id)
        const current = await tx.devProject.findUnique({
          where: { id },
          select: { details: true, updatedAt: true },
        })
        // Version d'abord : un formulaire périmé reçoit « stale », pas un refus sur un champ qu'il n'a pas changé.
        const version = checkRowVersion(current, expectedVersion)
        if (!version.ok) return version
        if (current === null) return fail({ code: "not_found" })

        if (resolvedRepo && !resolvedRepo.ok) return resolvedRepo
        const repo = resolvedRepo?.value ?? fields.repo
        if (
          repo &&
          (await tx.devProject.count({ where: { repo: sameRepo(repo), id: { not: id } } })) > 0
        ) {
          return fail({ code: "repo_taken" })
        }
        if (publicProjectIds) {
          const refused = await publicProjectError(tx, publicProjectIds, id)
          if (refused) return fail(refused)
        }
        const details = section
          ? resolveDetailsSection(current.details ?? DEV_PROJECT_DETAILS_TEMPLATE, section)
          : null
        if (details && !details.ok) return details

        // `updatedAt` explicite : des liens seuls doivent aussi changer la version.
        await tx.devProject.update({
          where: { id },
          data: {
            ...fields,
            repo,
            details: details?.value ?? fields.details,
            updatedAt: new Date(),
            ...(publicProjectIds && {
              publicProjects: {
                deleteMany: {},
                createMany: { data: linksOf(publicProjectIds) },
              },
            }),
          },
        })
        return ok({ id })
      },
    ),
  )
}

export type DevProjectDeleteError =
  NotFound | { code: "has_cards" | "has_audits" | "has_sessions"; count: number }

// Les liens partent en cascade, les projets publics restent. Le verrou range la suppression et la création d'une carte, d'un audit ou d'une session dans un ordre.
export function deleteDevProject(
  id: DevProjectId,
): Promise<DomainResult<DevProjectWritten, DevProjectDeleteError>> {
  return prisma.$transaction(
    async (tx): Promise<DomainResult<DevProjectWritten, DevProjectDeleteError>> => {
      await lockRow(tx, "DevProject", id)
      const cards = await tx.devCard.count({ where: { projectId: id } })
      if (cards > 0) return fail({ code: "has_cards", count: cards })
      const audits = await tx.devAudit.count({ where: { projectId: id } })
      if (audits > 0) return fail({ code: "has_audits", count: audits })
      const sessions = await tx.devSpecSession.count({ where: { projectId: id } })
      if (sessions > 0) return fail({ code: "has_sessions", count: sessions })

      const { count } = await tx.devProject.deleteMany({ where: { id } })
      return count === 0 ? fail({ code: "not_found" }) : ok({ id })
    },
  )
}
