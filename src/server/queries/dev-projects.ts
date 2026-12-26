import "server-only"

import type { DevProjectStatus, Prisma } from "@/generated/prisma/client"
import { journalState, type JournalState } from "@/lib/admin/journal"
import { compareDevProjects } from "@/lib/dev/dev-projects"
import { devProjectIdSchema, projectIdSchema, type DevProjectId, type ProjectId } from "@/lib/ids"
import { prisma } from "@/lib/prisma"
import { recordVersion } from "@/lib/record-version"
import { listRepos } from "@/server/agent-os/client"
import { findProjectAuditSummary, type ProjectAuditSummary } from "@/server/queries/dev-audits"
import { findDevCards, type DevCardRow, type TasksByRun } from "@/server/queries/dev-cards"
import { countDevSpecSessions } from "@/server/queries/dev-spec-sessions"
import { toPublicProjectLink, type PublicProjectLink } from "@/server/queries/public-project-link"

export interface DevProjectRow {
  readonly id: DevProjectId
  readonly name: string
  readonly description: string
  readonly status: DevProjectStatus
  readonly repo: string | null
  readonly siteUrl: string | null
  readonly journal: JournalState
  readonly publicProjects: readonly PublicProjectLink[]
}

export type ActiveDevProject = Pick<DevProjectRow, "id" | "name">

export interface DevProjectPageData extends DevProjectRow {
  readonly details: string | null
  readonly version: string
}

export type RepoOptions =
  | {
      readonly status: "available"
      readonly repos: readonly { readonly value: string; readonly archived: boolean }[]
    }
  | { readonly status: "unavailable" }

const devProjectSelect = {
  id: true,
  name: true,
  description: true,
  status: true,
  repo: true,
  siteUrl: true,
  details: true,
  updatedAt: true,
  publicProjects: {
    select: { project: { select: { id: true, titleFr: true, status: true } } },
    orderBy: { project: { titleFr: "asc" } },
  },
} as const satisfies Prisma.DevProjectSelect

type DevProjectQueryRow = Prisma.DevProjectGetPayload<{ select: typeof devProjectSelect }>

const toDevProjectRow = (row: DevProjectQueryRow): DevProjectRow => ({
  id: devProjectIdSchema.parse(row.id),
  name: row.name,
  description: row.description,
  status: row.status,
  repo: row.repo,
  siteUrl: row.siteUrl,
  journal: journalState(row.details),
  publicProjects: row.publicProjects.map(({ project }) => toPublicProjectLink(project)),
})

export async function findDevProjectsForAdmin(): Promise<DevProjectRow[]> {
  const rows = await prisma.devProject.findMany({ select: devProjectSelect })
  return rows.map(toDevProjectRow).toSorted(compareDevProjects)
}

export async function findDevProjectForAdmin(id: DevProjectId): Promise<DevProjectPageData | null> {
  const row = await prisma.devProject.findUnique({ where: { id }, select: devProjectSelect })
  return (
    row && {
      ...toDevProjectRow(row),
      details: row.details,
      version: recordVersion([row.updatedAt]),
    }
  )
}

export async function findDevProjectName(id: DevProjectId): Promise<string | null> {
  const row = await prisma.devProject.findUnique({ where: { id }, select: { name: true } })
  return row?.name ?? null
}

export async function findActiveDevProjects(): Promise<ActiveDevProject[]> {
  const rows = await prisma.devProject.findMany({
    where: { status: "ACTIF" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  })
  return rows.map(({ id, name }) => ({ id: devProjectIdSchema.parse(id), name }))
}

export interface DevProjectOption {
  readonly value: DevProjectId
  readonly label: string
  readonly secondary?: string
  readonly hasRepo: boolean
  readonly hasSite: boolean
}

// Archivé : plus proposé à l'écran, le domaine l'accepte encore.
export async function findDevProjectOptions(
  where: Prisma.DevProjectWhereInput = {},
): Promise<DevProjectOption[]> {
  const rows = await prisma.devProject.findMany({
    where: { status: { not: "ARCHIVE" }, ...where },
    select: { id: true, name: true, repo: true, siteUrl: true },
    orderBy: { name: "asc" },
  })
  return rows.map(({ id, name, repo, siteUrl }) => ({
    value: devProjectIdSchema.parse(id),
    label: name,
    secondary: repo ?? undefined,
    hasRepo: repo !== null,
    hasSite: siteUrl !== null,
  }))
}

/** Les projets qui ont un dépôt : ceux qu'un audit ou une session de specs peut viser. */
export const findRepoProjectOptions = (): Promise<DevProjectOption[]> =>
  findDevProjectOptions({ repo: { not: null } })

// Les liens de `id` sont gardés quel que soit leur type : sans option, le champ afficherait leur identifiant.
export async function findPublicProjectOptions(
  id: DevProjectId | null,
): Promise<{ value: ProjectId; label: string }[]> {
  const free = { type: "PERSONAL", devProjectLink: { is: null } } as const
  const rows = await prisma.project.findMany({
    where: id === null ? free : { OR: [free, { devProjectLink: { is: { devProjectId: id } } }] },
    select: { id: true, titleFr: true },
    orderBy: { titleFr: "asc" },
  })
  return rows.map((row) => ({ value: projectIdSchema.parse(row.id), label: row.titleFr }))
}

// Le dépôt du projet reste proposé, même retiré de la GitHub App, sous son nom enregistré : la valeur du champ doit y correspondre.
export async function findRepoOptions(current: string | null): Promise<RepoOptions> {
  const listed = await listRepos()
  if (!listed.ok) return { status: "unavailable" }

  const rows = await prisma.devProject.findMany({
    where: { repo: { not: null } },
    select: { repo: true },
  })
  const taken = new Set(rows.map(({ repo }) => repo?.toLowerCase()))
  const own = current?.toLowerCase()
  const isOwn = (repo: { full_name: string }) => repo.full_name.toLowerCase() === own
  const free = listed.value
    .filter((repo) => !isOwn(repo) && !taken.has(repo.full_name.toLowerCase()))
    .map(({ full_name, archived }) => ({ value: full_name, archived }))
  const kept =
    current === null
      ? []
      : [{ value: current, archived: listed.value.find(isOwn)?.archived ?? false }]

  return {
    status: "available",
    repos: [...kept, ...free].toSorted((a, b) => a.value.localeCompare(b.value, "fr")),
  }
}

/** Ce que la base sait du travail d'un projet : ses cartes, leurs runs, ses audits et ses sessions de specs. */
export interface ProjectActivity extends ProjectAuditSummary {
  readonly cards: readonly DevCardRow[]
  readonly sessionCount: number
}

export async function findProjectActivity(
  id: DevProjectId,
  tasks?: TasksByRun,
): Promise<ProjectActivity> {
  const [cards, audits, sessionCount] = await Promise.all([
    findDevCards({ projectId: id }, tasks),
    findProjectAuditSummary(id),
    countDevSpecSessions(id),
  ])
  return { cards, ...audits, sessionCount }
}
