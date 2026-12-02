const SAFE_PROTOCOLS: readonly string[] = ["http:", "https:"]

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

// Saisie libre : seuls les chiffres et le « + » initial composent l'appel. Le « (0) » d'un numéro
// international est le préfixe national, qu'on ne compose pas après l'indicatif.
export function telHref(phone: string): `tel:${string}` | null {
  const international = phone.trim().startsWith("+")
  const digits = (international ? phone.replace("(0)", "") : phone).replace(/\D/g, "")
  if (digits === "") return null
  return `tel:${international ? "+" : ""}${digits}`
}

// Une adresse saisie librement ou par un agent : `?`, `&` ou une espace injecteraient des en-têtes dans le mail.
export function mailtoHref(email: string): `mailto:${string}` | null {
  return /^[^\s@?&#/]+@[^\s@?&#/]+\.[^\s@?&#/]+$/.test(email) ? `mailto:${email}` : null
}
