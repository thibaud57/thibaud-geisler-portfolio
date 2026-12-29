import { z } from "zod"

// Un seul champ pour l'outil et pour le schéma strict de chaque entité : la description est celle que lit l'agent.
export const deleteLabelField = z
  .string()
  .trim()
  .min(1)
  .describe(
    "Exact name of the record, as returned by search or query (case and accents count). The deletion is refused when it differs from the stored name.",
  )

export function deleteSchemaOf<TEntity extends z.ZodLiteral<string>, TId extends z.ZodType>(
  entity: TEntity,
  id: TId,
) {
  return z.strictObject({ entity, id, label: deleteLabelField })
}
