import { z } from "zod"

import {
  type Extension,
  extensionOfMime,
  ICON_SOURCE_EXTENSIONS,
  labelOf,
  mimeOf,
  type MimeOf,
  mimeTypesOf,
} from "@/lib/file-types"
import type { CascadeItem } from "@/server/mcp/entity-definition"
import type { DomainResult } from "@/server/result"

// Types qu'un agent peut déposer, tous domaines confondus : chaque emplacement déclare le sien dans son domaine.
// Le SVG et l'ICO n'entrent que dans le logo du CRM, rastérisé en PNG : jamais stocké ni servi tel quel.
export const UPLOAD_EXTENSIONS = [
  ...ICON_SOURCE_EXTENSIONS,
  "pdf",
] as const satisfies readonly Extension[]

export type UploadExtension = (typeof UPLOAD_EXTENSIONS)[number]

export type UploadContentType = MimeOf<UploadExtension>

export const UPLOAD_CONTENT_TYPES = mimeTypesOf(UPLOAD_EXTENSIONS)

export const IMAGE_UPLOAD_EXTENSIONS = [
  "png",
  "jpg",
  "webp",
] as const satisfies readonly UploadExtension[]

// Pièce justificative d'une fiche : une image ou un PDF.
export const DOCUMENT_UPLOAD_EXTENSIONS = [
  ...IMAGE_UPLOAD_EXTENSIONS,
  "pdf",
] as const satisfies readonly UploadExtension[]

// `noun` porte son article : « A loan », « An invoice ».
export const wrongSlot = (noun: string, slot: string): string => `${noun} takes the slot "${slot}".`

// Le type MIME que l'agent annonce se parse en extension à la frontière : le reste du code ne manipule que l'extension.
// `describe` va sur le côté MIME, celui que l'agent lit dans le JSON Schema.
export const uploadTypeCodec = (accepted: z.ZodType<UploadContentType, UploadContentType>) =>
  z.codec(accepted, z.enum(UPLOAD_EXTENSIONS), {
    decode: (mime, payload) => {
      const extension = extensionOfMime(UPLOAD_EXTENSIONS, mime)
      if (extension === null) {
        payload.issues.push({ code: "custom", input: mime, message: `No extension for ${mime}.` })
        return z.NEVER
      }
      return extension
    },
    encode: mimeOf,
  })

// « PNG, JPG or WebP » : une seule prose des formats pour la doc des cibles, leurs refus et la description de l'outil.
export const formatsProse = (extensions: readonly Extension[]): string =>
  new Intl.ListFormat("en-GB", { type: "disjunction" }).format(new Set(extensions.map(labelOf)))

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
  // Refus que l'agent lit : fichier que la cible ne sait pas transformer (logo du CRM), CRA envoyé entre le ticket et le dépôt.
  | { code: "file_rejected"; reason: string }

// Cibles de dépôt d'un domaine : l'outil et la route n'en connaissent que ce contrat.
export interface DomainUploads {
  // Lu par l'agent : les emplacements acceptés et ce que rend le dépôt.
  docs: string
  // Entités qui portent un fichier : valeurs de `entity` de l'outil, que l'agent lit dans le schéma.
  entities: readonly [string, ...string[]]
  // Types acceptés par emplacement d'une fiche, indexés par le nom du `slot`.
  slots: Record<string, readonly UploadExtension[]>
  // Type imposé de chaque fichier fixe, indexé par son nom.
  files: Record<string, UploadExtension>
  // Message qui nomme la correction quand la cible n'existe pas, `null` sinon.
  check(target: UploadTarget): Promise<string | null>
  store(
    target: UploadTarget,
    file: { bytes: Uint8Array; extension: UploadExtension },
  ): Promise<DomainResult<StoredUpload, UploadStoreError>>
}
