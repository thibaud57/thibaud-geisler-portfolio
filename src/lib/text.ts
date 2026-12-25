export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const countOf = (count: number, noun: string) => `${count} ${count > 1 ? `${noun}s` : noun}`

// `Intl` en fr-FR signe un négatif d'un trait d'union, pas du signe moins.
export const typographicMinus = (formatted: string): string => formatted.replace("-", "−")

export interface Named {
  readonly id: string
  readonly name: string
}

// Tri en français ici : la base range « Électricité » après « Taxe foncière ».
export function compareNames(a: Named, b: Named): number {
  return a.name.localeCompare(b.name, "fr") || a.id.localeCompare(b.id)
}
