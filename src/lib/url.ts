const SAFE_PROTOCOLS: readonly string[] = ["http:", "https:"]

export const HTTP_SCHEME = /^https?:\/\//i

// Les URL externes des projets et des entreprises viennent de la base, sans schéma Zod à
// l'écriture. Un `javascript:` ou un `data:text/html` y deviendrait un XSS stocké au clic.
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null

  try {
    return SAFE_PROTOCOLS.includes(new URL(url).protocol) ? url : null
  } catch {
    return null
  }
}

// Saisie libre : un lien seulement pour un numéro seul, écrit avec ses séparateurs usuels. Deux numéros ou un
// poste à la suite composeraient un numéro faux. Le « (0) » d'un numéro international est le préfixe national,
// qu'on ne compose pas après l'indicatif.
export function telHref(phone: string): `tel:${string}` | null {
  const trimmed = phone.trim()
  const dialed = (trimmed.startsWith("+") ? trimmed.replace("(0)", "") : trimmed).replace(
    /[\s.\-()]/g,
    "",
  )
  return /^\+?\d{3,15}$/.test(dialed) ? `tel:${dialed}` : null
}

// Une adresse saisie librement ou par un agent : `?`, `&` ou une espace injecteraient des en-têtes dans le mail.
export function mailtoHref(email: string): `mailto:${string}` | null {
  return /^[^\s@?&#/]+@[^\s@?&#/]+\.[^\s@?&#/]+$/.test(email) ? `mailto:${email}` : null
}
