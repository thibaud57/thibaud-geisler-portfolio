"use client"

import { useMemo } from "react"
import { FolderKanban } from "lucide-react"
import { useRouter } from "next/navigation"

import { DeleteDevProjectDialog } from "@/components/features/admin/dev/projects/DeleteDevProjectDialog"
import { DEV_PROJECT_COLUMN_WIDTHS as WIDTHS } from "@/components/features/admin/dev/projects/dev-project-table-widths"
import { PhaseRings } from "@/components/features/admin/dev/projects/PhaseRings"
import {
  useRepoProgress,
  type RepoProgressReads,
} from "@/components/features/admin/dev/projects/use-repo-progress"
import { enumBadge } from "@/components/features/admin/display/badges"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { FactValueSkeleton } from "@/components/features/admin/display/FactCard"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import { recordLinksCell } from "@/components/features/admin/display/record-links"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import { EditRowLink } from "@/components/features/admin/table/EditRowLink"
import {
  actionsColumn,
  enumFacet,
  stackedLinesCell,
} from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import { Skeleton } from "@/components/ui/skeleton"
import type { Facet } from "@/lib/admin/facets"
import { JOURNAL_WRITTEN_BADGE } from "@/lib/admin/journal"
import { devProjectPagePath } from "@/lib/admin/routes"
import { assertNever } from "@/lib/assert-never"
import {
  DEV_PROJECT_FIELD_LABELS as LABELS,
  DEV_PROJECT_STATUS_ICONS,
  DEV_PROJECT_STATUS_LABELS,
  DEV_PROJECT_STATUSES,
  devProjectGlyph,
} from "@/lib/dev/dev-projects"
import { deliveredShare } from "@/lib/dev/features"
import type { RepoProgress } from "@/lib/dev/project-facts"
import type { DevProjectRow } from "@/server/queries/dev-projects"

export type ListedDevProject = DevProjectRow & { readonly openCards: number }

type LineProgress = RepoProgress | { readonly kind: "none" } | { readonly kind: "pending" }

type ProjectLine = ListedDevProject & { readonly progress: LineProgress }

function featuresCell({ progress }: ProjectLine) {
  switch (progress.kind) {
    case "none":
      return null
    case "pending":
      return <Skeleton className="ml-auto h-5 w-11" />
    case "unavailable":
      return <span className="text-muted-foreground">Indisponible</span>
    case "read":
      return <PhaseRings phases={progress.phases} />
    default:
      return assertNever(progress)
  }
}

function currentCell({ progress }: ProjectLine) {
  switch (progress.kind) {
    case "none":
    case "unavailable":
      return null
    case "pending":
      return <FactValueSkeleton />
    case "read":
      return stackedLinesCell(progress.current)
    default:
      return assertNever(progress)
  }
}

// Une ligne sans anneau, pas encore lue comprise, se range avant toutes les parts.
const featuresRank = ({ progress }: ProjectLine): number =>
  (progress.kind === "read" ? deliveredShare(progress.phases) : null) ?? -1

const currentTitle = ({ progress }: ProjectLine): string =>
  (progress.kind === "read" ? progress.current?.primary : null) ?? ""

function rowActions(project: DevProjectRow) {
  return (
    <>
      <EditRowLink href={devProjectPagePath(project.id)} label={`Modifier ${project.name}`} />
      <DeleteDevProjectDialog project={project} />
    </>
  )
}

function publicProjectsCell({ publicProjects }: DevProjectRow) {
  return recordLinksCell(
    publicProjects.map(({ id, href, title }) => ({ key: id, href, label: title })),
  )
}

const COLUMNS: readonly Column<ProjectLine>[] = [
  {
    key: "project",
    header: LABELS.project,
    width: WIDTHS.project,
    identity: true,
    sortValue: ({ name }) => name,
    searchValue: ({ name, description, repo }) => [name, description, repo].join(" "),
    cell: ({ name, description, repo }) => (
      <TitleCell
        title={name}
        subtitle={description}
        leading={<GlyphTile icon={devProjectGlyph(repo)} />}
      />
    ),
  },
  {
    key: "status",
    header: LABELS.status,
    width: WIDTHS.status,
    cell: ({ status }) => enumBadge(status, DEV_PROJECT_STATUS_LABELS, DEV_PROJECT_STATUS_ICONS),
  },
  {
    key: "features",
    header: LABELS.features,
    width: WIDTHS.features,
    align: "right",
    sortValue: featuresRank,
    cell: featuresCell,
  },
  {
    key: "current",
    header: LABELS.current,
    width: WIDTHS.current,
    sortValue: currentTitle,
    cell: currentCell,
  },
  {
    key: "publicProjects",
    header: LABELS.publicProjects,
    width: WIDTHS.publicProjects,
    cell: publicProjectsCell,
  },
  {
    key: "journal",
    header: LABELS.journal,
    width: WIDTHS.journal,
    cell: ({ journal }) =>
      journal === "written" ? (
        <EnumBadge label={JOURNAL_WRITTEN_BADGE.label} icon={JOURNAL_WRITTEN_BADGE.icon} />
      ) : null,
  },
  {
    key: "cards",
    header: LABELS.cards,
    width: WIDTHS.cards,
    align: "right",
    className: "tabular-nums",
    sortValue: ({ openCards }) => openCards,
    cell: ({ openCards }) => (openCards > 0 ? openCards : null),
  },
  actionsColumn(rowActions),
]

const FACETS: readonly Facet<ProjectLine, "status">[] = [
  enumFacet(
    "status",
    LABELS.status,
    DEV_PROJECT_STATUSES,
    DEV_PROJECT_STATUS_LABELS,
    (project) => project.status,
  ),
]

interface Props {
  projects: readonly ListedDevProject[]
  // Une lecture par projet qui a un dépôt.
  progressReads: RepoProgressReads
}

export function DevProjectsTable({ projects, progressReads }: Props) {
  const router = useRouter()
  const answers = useRepoProgress(progressReads)
  const lines = useMemo(
    () =>
      projects.map((project): ProjectLine => ({
        ...project,
        progress:
          project.repo === null
            ? { kind: "none" }
            : (answers.get(project.id) ?? { kind: "pending" }),
      })),
    [projects, answers],
  )

  return (
    <DataTable
      rows={lines}
      columns={COLUMNS}
      getRowId={(project) => project.id}
      searchPlaceholder="Rechercher un projet"
      noun="projet"
      onRowClick={(project) => {
        router.push(devProjectPagePath(project.id))
      }}
      rowLabel={(project) => project.name}
      facets={FACETS}
      empty={{
        icon: FolderKanban,
        title: "Aucun projet",
        description: "Aucun projet pour le moment. Créez-en un via le bouton ci-dessus.",
      }}
    />
  )
}
