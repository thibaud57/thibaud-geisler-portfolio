import { z } from "zod"

import type { CascadeItem } from "@/server/mcp/entity-definition"
import type { DomainResult } from "@/server/result"

export const UPLOAD_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
] as const

export type UploadContentType = (typeof UPLOAD_CONTENT_TYPES)[number]

export const IMAGE_UPLOAD_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const satisfies readonly UploadContentType[]

export type ImageUploadType = (typeof IMAGE_UPLOAD_TYPES)[number]

export const EXTENSION_OF_TYPE = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
} as const satisfies Record<UploadContentType, string>

// Sans cast : `find` rend la valeur de la liste elle-même.
export const uploadContentTypeOf = (value: string): UploadContentType | undefined =>
  UPLOAD_CONTENT_TYPES.find((type) => type === value)

// Chaîne vide refusée : un ticket émis sur une cible sans nom ne se rattacherait à rien.
const nonEmpty = z.string().min(1)

export const uploadTargetSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("record"),
    entity: nonEmpty,
    id: nonEmpty,
    slot: nonEmpty,
    name: nonEmpty.optional(),
  }),
  z.strictObject({ kind: z.literal("file"), file: nonEmpty }),
])

export type UploadTarget = z.infer<typeof uploadTargetSchema>

export interface StoredUpload {
  key: string
  // Nul pour une clé que la route publique ne sert pas à coup sûr (logo d'entreprise).
  path: string | null
  cascade: readonly CascadeItem[]
}

export type UploadStoreError =
  | { code: "target_gone" }
  // Cible qui transforme le fichier et le refuse (logo du CRM) ; le portfolio ne le rend pas.
  | { code: "file_rejected"; reason: string }

// Cibles de dépôt d'un domaine : l'outil et la route n'en connaissent que ce contrat.
export interface DomainUploads {
  // Lu par l'agent : les emplacements acceptés et ce que rend le dépôt.
  docs: string
  // Entités qui portent un fichier : valeurs de `entity` de l'outil, que l'agent lit dans le schéma.
  entities: readonly [string, ...string[]]
  // Types acceptés par emplacement d'une fiche, indexés par le nom du `slot`.
  slots: Record<string, readonly UploadContentType[]>
  // Type imposé de chaque fichier fixe, indexé par son nom.
  files: Record<string, UploadContentType>
  // Message qui nomme la correction quand la cible n'existe pas, `null` sinon.
  check(target: UploadTarget, contentType: UploadContentType): Promise<string | null>
  store(
    target: UploadTarget,
    file: { bytes: Uint8Array; contentType: UploadContentType },
  ): Promise<DomainResult<StoredUpload, UploadStoreError>>
}
