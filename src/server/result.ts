export type DomainResult<T, E extends { code: string }> =
  { ok: true; value: T } | { ok: false; error: E }

export const ok = <T>(value: T): { ok: true; value: T } => ({ ok: true, value })

export const fail = <E extends { code: string }>(error: E): { ok: false; error: E } => ({
  ok: false,
  error,
})

export interface NotFound {
  code: "not_found"
}
