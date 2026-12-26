import { z } from "zod"

export const RECORD_LABELS_PATH = "/admin/api/record-labels"

export const MAX_RECORD_REFS = 50

export interface RecordRef {
  readonly entity: string
  readonly id: string
}

/** Fiche citée par un fil ; `writtenBy` nomme l'appel qui l'a écrite, suppression exclue. */
export interface CitedRecord extends RecordRef {
  readonly writtenBy?: string
}

export const recordKeyOf = ({ entity, id }: RecordRef): string => `${entity}:${id}`

// Coupée au premier « : » : l'identifiant d'une déclaration en contient
const recordRefSchema = z
  .string()
  .regex(/^[^:]+:/)
  .transform((key): RecordRef => {
    const cut = key.indexOf(":")
    return { entity: key.slice(0, cut), id: key.slice(cut + 1) }
  })

export const recordRefsSchema = z.array(recordRefSchema).min(1).max(MAX_RECORD_REFS)

// Vide ou porteur d'un octet nul, que Postgres refuse : aucune fiche derrière un tel identifiant
export const readableIdSchema = z
  .string()
  .trim()
  .min(1)
  .refine((id) => !id.includes("\u0000"))

/** `label` nul : la fiche existe mais n'a pas de nom à montrer. */
const recordLabelSchema = z.object({ label: z.string().nullable() })

export type RecordLabel = z.infer<typeof recordLabelSchema>

/** Réponse de `GET /admin/api/record-labels`, relue par le navigateur ; `null` : fiche introuvable. */
export const recordLabelsResponseSchema = z.object({
  labels: z.record(z.string(), recordLabelSchema.nullable()),
})

export type RecordLabelsResponse = z.infer<typeof recordLabelsResponseSchema>
