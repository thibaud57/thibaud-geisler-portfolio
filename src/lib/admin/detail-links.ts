export const DETAIL_PARAM = "detail"

export function detailHref<P extends string>(path: P, id: string): `${P}?detail=${string}` {
  return `${path}?${DETAIL_PARAM}=${id}`
}

// Pour une page qui porte déjà une requête (`?mission=`) : `detail` s'y ajoute au lieu de la remplacer.
export function withDetail(href: string, id: string): string {
  const [path = href, query = ""] = href.split("?")
  const params = new URLSearchParams(query)
  params.set(DETAIL_PARAM, id)

  return `${path}?${params}`
}
