import "server-only"

// Pagination en mémoire des listes que les lectures rendent déjà ordonnées. `newestFirst` : la lecture rend du plus récent au plus ancien, `asc` (défaut de l'outil) remonte alors du plus ancien.
export function pageOf<T, R>(
  items: readonly T[],
  { order, limit, offset }: { order: "asc" | "desc"; limit: number; offset: number },
  view: (item: T) => R,
  { newestFirst = false }: { newestFirst?: boolean } = {},
): { rows: R[]; total: number } {
  const reversed = newestFirst ? order === "asc" : order === "desc"
  const ordered = reversed ? items.toReversed() : items
  return { rows: ordered.slice(offset, offset + limit).map(view), total: items.length }
}
