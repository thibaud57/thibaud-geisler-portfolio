export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const countOf = (count: number, noun: string) => `${count} ${count > 1 ? `${noun}s` : noun}`

const LIST = new Intl.ListFormat("fr", { type: "conjunction" })

// « a, b et c »
export const formatList = (items: readonly string[]): string => LIST.format(items)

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

// La longueur telle qu'agent-os la compte : un emoji vaut un, pas deux comme pour `length`.
export const codePointLength = (text: string) => Array.from(text).length
