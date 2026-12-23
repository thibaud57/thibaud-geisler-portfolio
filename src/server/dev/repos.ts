import "server-only"

import { listRepos } from "@/server/agent-os/client"
import { fail, ok, type DomainResult } from "@/server/result"

export type RepoError = { code: "repo_not_in_app" } | { code: "repos_unavailable" }

// GitHub ignore la casse d'un nom de dépôt, l'unicité en base non : le nom exact s'enregistre.
export async function resolveRepo(repo: string): Promise<DomainResult<string, RepoError>> {
  const repos = await listRepos()
  if (!repos.ok) return fail({ code: "repos_unavailable" })

  const wanted = repo.toLowerCase()
  const found = repos.value.find(({ full_name }) => full_name.toLowerCase() === wanted)
  return found ? ok(found.full_name) : fail({ code: "repo_not_in_app" })
}
