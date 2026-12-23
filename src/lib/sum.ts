export const sum = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0)

// Sans aucune valeur il n'y a rien à sommer : vide, jamais zéro.
export const sumOrNull = (values: readonly number[]): number | null =>
  values.length === 0 ? null : sum(values)
