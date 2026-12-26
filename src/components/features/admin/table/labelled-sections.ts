import type { Sections } from "@/components/features/admin/table/sections"
import { requireOption } from "@/lib/is-one-of"
import { keysOf } from "@/lib/keys-of"

// Des groupes connus d'avance, dans l'ordre de leurs libellés.
export function labelledSections<T, G extends string>(
  labels: Record<G, string>,
  groupOf: (row: T) => G,
  meta: (rows: readonly T[]) => string,
): Sections<T> {
  const groups = keysOf(labels)
  const rank = (key: string) => groups.indexOf(requireOption(groups, key))
  return {
    key: groupOf,
    label: (key) => labels[requireOption(groups, key)],
    compare: (a, b) => rank(a) - rank(b),
    meta,
  }
}
