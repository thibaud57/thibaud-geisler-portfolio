export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const countOf = (count: number, noun: string) => `${count} ${count > 1 ? `${noun}s` : noun}`

// La longueur telle qu'agent-os la compte : un emoji vaut un, pas deux comme pour `length`.
export const codePointLength = (text: string) => Array.from(text).length
