// Aucun import à alias : `next.config.ts` lit ce module, hors de la résolution de `@/`.
export const SENTRY_ORG = "tg-ws"

// Recherche par identifiant court : l'adresse directe d'une issue demanderait son id numérique, donc l'API.
export function sentryIssueUrl(shortId: string): string {
  return `https://${SENTRY_ORG}.sentry.io/issues/?query=${shortId}`
}
