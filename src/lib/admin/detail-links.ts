export const DETAIL_PARAM = "detail"

export function detailHref<P extends string>(path: P, id: string): `${P}?detail=${string}` {
  return `${path}?${DETAIL_PARAM}=${id}`
}
