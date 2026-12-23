import "server-only"

import type { Prisma } from "@/generated/prisma/client"
import { listRepos } from "@/server/agent-os/client"
import { fail, ok, type DomainResult } from "@/server/result"

export type RepoError = { code: "repo_not_in_app" } | { code: "repos_unavailable" }

// Sans casse, comme GitHub et l'écran. La comparaison passe par ILIKE, que Prisma n'échappe pas : `_`, permis dans un nom de dépôt, y serait un joker.
export const sameRepo = (repo: string) =>
  ({ equals: repo.replaceAll("_", "\\_"), mode: "insensitive" }) satisfies Prisma.StringFilter

// GitHub ignore la casse d'un nom de dépôt, l'unicité en base non : le nom exact s'enregistre.
export async function resolveRepo(repo: string): Promise<DomainResult<string, RepoError>> {
  const repos = await listRepos()
  if (!repos.ok) return fail({ code: "repos_unavailable" })

  const wanted = repo.toLowerCase()
  const found = repos.value.find(({ full_name }) => full_name.toLowerCase() === wanted)
  return found ? ok(found.full_name) : fail({ code: "repo_not_in_app" })
}
