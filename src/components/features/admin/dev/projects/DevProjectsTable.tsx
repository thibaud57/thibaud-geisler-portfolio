"use client"

import { FolderKanban } from "lucide-react"
import { useRouter } from "next/navigation"

import { DeleteDevProjectDialog } from "@/components/features/admin/dev/projects/DeleteDevProjectDialog"
import { DEV_PROJECT_COLUMN_WIDTHS as WIDTHS } from "@/components/features/admin/dev/projects/dev-project-table-widths"
import { EnumBadge } from "@/components/features/admin/display/EnumBadge"
import { GlyphTile } from "@/components/features/admin/display/GlyphTile"
import { recordLinksCell } from "@/components/features/admin/display/record-links"
import { DataTable, type Column } from "@/components/features/admin/table/DataTable"
import { EditRowLink } from "@/components/features/admin/table/EditRowLink"
import { actionsColumn, enumFacet } from "@/components/features/admin/table/table-cells"
import { TitleCell } from "@/components/features/admin/table/TitleCell"
import type { Facet } from "@/lib/admin/facets"
import { JOURNAL_WRITTEN_BADGE } from "@/lib/admin/journal"
import { devProjectPagePath } from "@/lib/admin/routes"
import {
  DEV_PROJECT_FIELD_LABELS as LABELS,
  DEV_PROJECT_STATUS_ICONS,
  DEV_PROJECT_STATUS_LABELS,
  DEV_PROJECT_STATUSES,
  devProjectGlyph,
} from "@/lib/dev/dev-projects"
import type { DevProjectRow } from "@/server/queries/dev-projects"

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

const COLUMNS: readonly Column<DevProjectRow>[] = [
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
    cell: ({ status }) => (
      <EnumBadge
        label={DEV_PROJECT_STATUS_LABELS[status]}
        icon={DEV_PROJECT_STATUS_ICONS[status]}
      />
    ),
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
  actionsColumn(rowActions),
]

const FACETS: readonly Facet<DevProjectRow, "status">[] = [
  enumFacet(
    "status",
    LABELS.status,
    DEV_PROJECT_STATUSES,
    DEV_PROJECT_STATUS_LABELS,
    (project) => project.status,
  ),
]

export function DevProjectsTable({ projects }: { projects: readonly DevProjectRow[] }) {
  const router = useRouter()

  return (
    <DataTable
      rows={projects}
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
