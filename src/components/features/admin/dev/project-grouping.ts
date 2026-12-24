import type { Sections } from "@/components/features/admin/table/sections"
import type { Facet } from "@/lib/admin/facets"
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

/** Une liste groupée par projet, les groupes rangés par nom. */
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
