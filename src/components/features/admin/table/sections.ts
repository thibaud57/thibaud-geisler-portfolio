import type { ReactNode } from "react"

// Groupes d'affichage d'une table : contrairement à `groupBy`, ils restent sous recherche, facettes et tri.
export interface Sections<T> {
  key: (row: T) => string
  label: (key: string) => ReactNode
  compare: (a: string, b: string) => number
  // Colonne que les groupes reprennent : constante dans un groupe, son tri range les groupes.
  column?: string
  meta: (rows: readonly T[]) => string
  pinned?: (row: T) => boolean
}

// Les lignes arrivent filtrées et triées : le partage en groupes conserve ce tri, lignes épinglées d'abord.
export function arrangeSections<T>(
  rows: readonly T[],
  { key, compare, column, meta, pinned }: Sections<T>,
  sortedColumn: string | undefined,
) {
  const inRowOrder = [...Map.groupBy(rows, key)]
  const groups =
    column !== undefined && column === sortedColumn
      ? inRowOrder
      : inRowOrder.sort(([a], [b]) => compare(a, b))
  const isPinned = (row: T) => pinned?.(row) ?? false

  return {
    rows: groups.flatMap(([, members]) => [
      ...members.filter(isPinned),
      ...members.filter((row) => !isPinned(row)),
    ]),
    metaByKey: new Map(groups.map(([groupKey, members]) => [groupKey, meta(members)])),
  }
}
