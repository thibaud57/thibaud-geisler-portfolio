interface BoardMove<T> {
  kind: "item" | "column"
  activeContainer: string
  activeIndex: number
  overContainer: string
  previousValue: Record<string, readonly T[]>
}

// Seul un changement de colonne s'enregistre : l'ordre dans une colonne n'est pas porté.
export function statusMoveFrom<S extends string, T>(
  move: BoardMove<T>,
  statuses: readonly S[],
): { item: T; status: S } | null {
  if (move.kind !== "item" || move.activeContainer === move.overContainer) return null
  const status = statuses.find((candidate) => candidate === move.overContainer)
  const item = move.previousValue[move.activeContainer]?.[move.activeIndex]
  return status !== undefined && item !== undefined ? { item, status } : null
}
