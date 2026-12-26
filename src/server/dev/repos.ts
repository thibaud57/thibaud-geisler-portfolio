import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { devProjectIdSchema, type DevProjectId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { listRepos } from "@/server/agent-os/client"
import { fail, ok, type DomainResult } from "@/server/result"

export type RepoError = { code: "repo_not_in_app" } | { code: "repos_unavailable" }

// Sans casse, comme GitHub et l'écran. La comparaison passe par ILIKE, que Prisma n'échappe pas : `_`, permis dans un nom de dépôt, y serait un joker.
export const sameRepo = (repo: string) =>
  ({ equals: repo.replaceAll("_", "\\_"), mode: "insensitive" }) satisfies Prisma.StringFilter

/** Les lectures d'un dépôt suivi, chacune avec son projet, le nom comparé sans la casse. Les autres sont écartées. */
export async function withTrackedProjects<T extends { readonly repo: string }>(
  reads: readonly T[],
): Promise<(T & { readonly projectId: DevProjectId })[]> {
  if (reads.length === 0) return []
  const projects = await prisma.devProject.findMany({
    where: { OR: reads.map(({ repo }) => ({ repo: sameRepo(repo) })) },
    select: { id: true, repo: true },
  })
  const projectIds = new Map(projects.map(({ id, repo }) => [repo?.toLowerCase(), id]))
  return reads.flatMap((read) => {
    const projectId = projectIds.get(read.repo.toLowerCase())
    return projectId === undefined
      ? []
      : [{ ...read, projectId: devProjectIdSchema.parse(projectId) }]
  })
}

// GitHub ignore la casse d'un nom de dépôt, l'unicité en base non : le nom exact s'enregistre.
export async function resolveRepo(repo: string): Promise<DomainResult<string, RepoError>> {
  const repos = await listRepos()
  if (!repos.ok) return fail({ code: "repos_unavailable" })

  const wanted = repo.toLowerCase()
  const found = repos.value.find(({ full_name }) => full_name.toLowerCase() === wanted)
  return found ? ok(found.full_name) : fail({ code: "repo_not_in_app" })
}
