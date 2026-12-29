import "server-only"

import { recordKeyOf, type RecordLabel, type RecordRef } from "@/lib/schemas/record-labels"

import { COMPTABILITE_ENTITIES } from "./comptabilite/registry"
import { CRM_ENTITIES } from "./crm/registry"
import { DEV_ENTITIES } from "./dev/registry"
import type { RegisteredEntity } from "./entity-definition"
import { FINANCES_ENTITIES } from "./finances/registry"
import { MISSIONS_ENTITIES } from "./missions/registry"
import { PORTFOLIO_ENTITIES } from "./portfolio/registry"

/** Les entités des domaines, toutes capables de nommer leurs fiches. */
export const NAMED_ENTITIES: readonly RegisteredEntity<string>[] = [
  ...CRM_ENTITIES,
  ...MISSIONS_ENTITIES,
  ...PORTFOLIO_ENTITIES,
  ...COMPTABILITE_ENTITIES,
  ...FINANCES_ENTITIES,
  ...DEV_ENTITIES,
]

const ENTITIES: ReadonlyMap<string, RegisteredEntity<string>> = new Map(
  NAMED_ENTITIES.map((entry) => [entry.entity, entry]),
)

/** Nom de chaque fiche référencée, par clé `<entity>:<id>` ; `null` pour une fiche introuvable ou un type inconnu. */
export async function findRecordLabels(
  refs: readonly RecordRef[],
): Promise<Map<string, RecordLabel | null>> {
  const unique = new Map(refs.map((ref) => [recordKeyOf(ref), ref]))
  const labels = await Promise.all(
    [...unique].map(
      async ([key, { entity, id }]) =>
        [key, (await ENTITIES.get(entity)?.labelOf(id)) ?? null] as const,
    ),
  )
  return new Map(labels)
}
