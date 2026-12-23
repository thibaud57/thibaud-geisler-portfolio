// Les groupes par année d'une liste, la plus récente en tête.
export function yearSections<T>(yearOf: (row: T) => number) {
  return {
    key: (row: T) => String(yearOf(row)),
    label: (year: string) => year,
    compare: (a: string, b: string) => b.localeCompare(a),
  }
}
