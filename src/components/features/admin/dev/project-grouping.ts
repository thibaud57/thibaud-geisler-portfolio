import type { Column } from "@/components/features/admin/table/DataTable"
import type { Sections } from "@/components/features/admin/table/sections"
import { truncatedCell } from "@/components/features/admin/table/table-cells"
import type { Facet } from "@/lib/admin/facets"
import { PROJECT_FILTER_PARAM } from "@/lib/admin/routes"
import { DEV_CARD_FIELD_LABELS } from "@/lib/dev/dev-cards"

interface ProjectRow {
  readonly project: { readonly id: string; readonly name: string }
}

// La clé est l'identifiant : deux projets homonymes restent deux entrées.
const projectNames = (rows: readonly ProjectRow[]) =>
  new Map<string, string>(rows.map(({ project }) => [project.id, project.name]))

// Les projets des lignes reçues, archivés compris : les options d'un formulaire ne les portent pas.
export function projectFacet<T extends ProjectRow>(rows: readonly T[]): Facet<T, "project"> {
  return {
    key: "project",
    label: DEV_CARD_FIELD_LABELS.projectId,
    options: Array.from(projectNames(rows), ([value, label]) => ({ value, label })).toSorted(
      (a, b) => a.label.localeCompare(b.label, "fr"),
    ),
    values: (row) => [row.project.id],
  }
}

/** La colonne « Projet » d'une liste à plat. */
export const projectColumn = <T extends ProjectRow>(width: number) =>
  ({
    key: "project",
    header: DEV_CARD_FIELD_LABELS.projectId,
    width,
    sortValue: ({ project }) => project.name,
    cell: ({ project }) => truncatedCell(project.name),
  }) satisfies Column<T>

export function projectSections<T extends ProjectRow>(
  rows: readonly T[],
  meta: (members: readonly T[]) => string,
): Sections<T> {
  const names = projectNames(rows)
  const nameOf = (id: string): string => {
    const name = names.get(id)
    if (name === undefined) throw new Error(`Unknown project group "${id}"`)
    return name
  }

  return {
    key: (row) => row.project.id,
    label: nameOf,
    compare: (a, b) => nameOf(a).localeCompare(nameOf(b), "fr"),
    meta,
  }
}

/**
 * Le filtre par projet que l'adresse pose sur une liste : un projet sans ligne, inconnu ou mal écrit est
 * ignoré. `tableKey` suit l'adresse, la table ne lisant sa sélection de départ qu'à son montage.
 */
export function projectFilterOf(
  rows: readonly ProjectRow[],
  { [PROJECT_FILTER_PARAM]: requested }: Readonly<Record<string, string | string[] | undefined>>,
) {
  const selections =
    typeof requested === "string" && rows.some(({ project }) => project.id === requested)
      ? { project: [requested] }
      : undefined
  return { tableKey: String(requested ?? ""), selections }
}
