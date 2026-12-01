/**
 * Abandon, réseau coupé ou corps illisible (session expirée, page d'erreur) : la route n'a pas pu répondre.
 * Toute autre erreur est un défaut du code : elle remonte.
 */
export const isBrowserFetchFailure = (err: unknown): boolean =>
  (err instanceof DOMException && err.name === "AbortError") ||
  err instanceof TypeError ||
  err instanceof SyntaxError
