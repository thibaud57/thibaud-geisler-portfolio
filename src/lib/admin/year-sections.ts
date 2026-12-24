export function yearSections<T>(yearOf: (row: T) => number) {
  return {
    key: (row: T) => String(yearOf(row)),
    label: (year: string) => year,
    compare: (a: string, b: string) => b.localeCompare(a),
    column: "year" as const,
  }
}
