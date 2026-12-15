export type DomainResult<T, E extends { code: string }> =
  { ok: true; value: T } | { ok: false; error: E }

export interface NotFound {
  code: "not_found"
}

// Les erreurs qu'un appelant traite à part : le `not_found` d'une suppression vaut déjà supprimé, jamais un refus.
export type Refusable<E extends { code: string }> = Exclude<E, NotFound>

export const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value })

export const fail = <E extends { code: string }>(error: E): { ok: false; error: E } => ({
  ok: false,
  error,
})
