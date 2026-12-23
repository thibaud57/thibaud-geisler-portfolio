export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export const countOf = (count: number, noun: string) => `${count} ${count > 1 ? `${noun}s` : noun}`
