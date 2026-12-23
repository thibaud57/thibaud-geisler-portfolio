export const SMOOTH_DRAIN_MS = 500
export const SMOOTH_MAX_CHAR_INTERVAL_MS = 5
export const SMOOTH_COMMIT_MS = 40
export const SMOOTH_BURST_MS = 100

/**
 * Longueur à montrer `elapsedMs` après l'arrivée d'un bloc, quand `shown` caractères sur `total` l'étaient.
 * `sinceGrowthMs` : écart entre les derniers blocs. Un écart trop court pour le direct est un rejeu, rendu entier.
 * Un onglet resté sans image dépasse `SMOOTH_DRAIN_MS` et rend tout de même.
 */
export function revealedLength(
  { shown, total }: { shown: number; total: number },
  elapsedMs: number,
  sinceGrowthMs: number,
): number {
  if (sinceGrowthMs < SMOOTH_BURST_MS) return total

  const drained = Math.ceil(((total - shown) * elapsedMs) / SMOOTH_DRAIN_MS)
  const slowest = Math.floor(elapsedMs / SMOOTH_MAX_CHAR_INTERVAL_MS)
  return Math.min(total, shown + Math.max(drained, slowest))
}

/** Ce que montre un texte à `shown` caractères près : un texte qui ne prolonge pas l'affiché se montre entier. */
export const displayedText = (markdown: string, shown: string): string =>
  markdown.startsWith(shown) ? shown : markdown

/** Début de `markdown` sur `length` unités, une de plus quand la coupe tomberait dans une paire de substitution. */
export function revealedText(markdown: string, length: number): string {
  const last = markdown.charCodeAt(length - 1)
  const splitsPair = last >= 0xd800 && last <= 0xdbff
  return markdown.slice(0, splitsPair ? length + 1 : length)
}
