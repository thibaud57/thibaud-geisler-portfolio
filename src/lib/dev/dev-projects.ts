import { SiGithub } from "@icons-pack/react-simple-icons"
import { Archive, CircleCheck, CircleDashed, CirclePause, FolderKanban } from "lucide-react"

import type { DevProjectStatus } from "@/generated/prisma/client"
import type { IconComponent } from "@/lib/icons"
import { tintedIcons } from "@/lib/tinted-icon"

export const DEV_PROJECTS_PAGE = {
  title: "Projets",
  subtitle: "Tous les projets, les actifs en premier.",
} as const

// Un même mot pour la colonne, la page et le formulaire.
export const DEV_PROJECT_FIELD_LABELS = {
  project: "Projet",
  name: "Nom",
  description: "Description",
  status: "Statut",
  features: "Features",
  current: "En cours",
  cards: "Cartes",
  repo: "Dépôt",
  site: "Site",
  publicProjects: "Projets publics",
  journal: "Journal",
  details: "Bilan",
} as const

// Ordre de la liste et des options, distinct de celui de l'enum en base.
export const DEV_PROJECT_STATUSES = [
  "ACTIF",
  "CONCEPTION",
  "EN_PAUSE",
  "ARCHIVE",
] as const satisfies readonly DevProjectStatus[]

export const DEV_PROJECT_STATUS_LABELS: Record<DevProjectStatus, string> = {
  CONCEPTION: "Conception",
  ACTIF: "Actif",
  EN_PAUSE: "En pause",
  ARCHIVE: "Archivé",
}

export const DEV_PROJECT_STATUS_ICONS: Record<DevProjectStatus, IconComponent> = tintedIcons({
  ACTIF: [CircleCheck, "success"],
  CONCEPTION: [CircleDashed, "muted"],
  EN_PAUSE: [CirclePause, "warning"],
  ARCHIVE: [Archive, "muted"],
})

interface SortableDevProject {
  readonly status: DevProjectStatus
  readonly name: string
}

export function compareDevProjects(a: SortableDevProject, b: SortableDevProject): number {
  return (
    DEV_PROJECT_STATUSES.indexOf(a.status) - DEV_PROJECT_STATUSES.indexOf(b.status) ||
    a.name.localeCompare(b.name, "fr")
  )
}

export const devProjectGlyph = (repo: string | null): IconComponent =>
  repo === null ? FolderKanban : SiGithub

export function githubRepoUrl(repo: string): string {
  return `https://github.com/${repo}`
}

// `develop` : une spec ou un plan y arrive avant toute release.
export function githubFileUrl(repo: string, path: string): string {
  return `${githubRepoUrl(repo)}/blob/develop/${path}`
}

export function githubFolderUrl(repo: string, path: string): string {
  return `${githubRepoUrl(repo)}/tree/develop/${path}`
}

// `HEAD` : la branche par défaut varie d'un dépôt à l'autre.
export function githubDocsUrl(repo: string): string {
  return `${githubRepoUrl(repo)}/tree/HEAD/docs`
}
