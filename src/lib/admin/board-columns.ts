// Une colonne par statut, dans l'ordre donné, vides comprises ; les lignes gardent le leur.
export function groupByStatus<S extends string, T extends { status: S }>(
  statuses: readonly S[],
  rows: readonly T[],
): { status: S; items: T[] }[] {
  return statuses.map((status) => ({ status, items: rows.filter((row) => row.status === status) }))
}
