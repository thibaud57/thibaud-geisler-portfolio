import type { AttachmentKind } from "@/generated/agent-os/types.gen"

// Preuve sur les octets d'un type, rendue par `src/server/file-proof.ts`.
export type FileProof =
  | { readonly kind: "sharp"; readonly format: "png" | "jpeg" | "webp" | "gif" }
  | { readonly kind: "pdf" }
  // Archive ZIP dont [Content_Types].xml déclare ce type pour la partie principale du document.
  | { readonly kind: "zip-ooxml"; readonly mainPartType: string }
  // Texte 8 bits ou UTF-16 à BOM : aucun octet NUL hors UTF-16.
  | { readonly kind: "text" }
  // Racine XML `<svg>` lue sans rien exécuter.
  | { readonly kind: "svg" }
  | { readonly kind: "ico" }

// `inline` : le navigateur l'affiche sans script possible. `attachment` : il se télécharge.
export type FileServing = "inline" | "attachment"

interface FileTypeEntry {
  readonly mime: string
  readonly proof: FileProof
  readonly serving: FileServing
  // Type d'agent-os que Claude lit, `null` quand il ne lit pas ce format.
  readonly agentKind: AttachmentKind | null
  // Capitalisation d'affichage : `jpg` et `jpeg` partagent un libellé.
  readonly label: string
}

const OOXML = "application/vnd.openxmlformats-officedocument"

const JPEG = {
  mime: "image/jpeg",
  proof: { kind: "sharp", format: "jpeg" },
  serving: "inline",
  agentKind: "jpeg",
  label: "JPG",
} as const satisfies FileTypeEntry

// Seule table des types de fichiers connus du portfolio : chaque destination en déclare un sous-ensemble
// (`as const satisfies readonly Extension[]`) et dérive d'ici ses types MIME, son attribut `accept` et ses libellés.
// Le premier d'un MIME partagé (`jpg`) est son extension canonique.
export const FILE_TYPES = {
  png: {
    mime: "image/png",
    proof: { kind: "sharp", format: "png" },
    serving: "inline",
    agentKind: "png",
    label: "PNG",
  },
  jpg: JPEG,
  jpeg: JPEG,
  webp: {
    mime: "image/webp",
    proof: { kind: "sharp", format: "webp" },
    serving: "inline",
    agentKind: "webp",
    label: "WebP",
  },
  gif: {
    mime: "image/gif",
    proof: { kind: "sharp", format: "gif" },
    serving: "inline",
    agentKind: "gif",
    label: "GIF",
  },
  // Jamais déposé ni servi tel quel : il n'entre que dans un logo, rastérisé en PNG.
  svg: {
    mime: "image/svg+xml",
    proof: { kind: "svg" },
    serving: "attachment",
    agentKind: null,
    label: "SVG",
  },
  ico: {
    mime: "image/x-icon",
    proof: { kind: "ico" },
    serving: "attachment",
    agentKind: null,
    label: "ICO",
  },
  pdf: {
    mime: "application/pdf",
    proof: { kind: "pdf" },
    serving: "inline",
    agentKind: "pdf",
    label: "PDF",
  },
  docx: {
    mime: `${OOXML}.wordprocessingml.document`,
    proof: { kind: "zip-ooxml", mainPartType: `${OOXML}.wordprocessingml.document.main+xml` },
    serving: "attachment",
    agentKind: null,
    label: "DOCX",
  },
  xlsx: {
    mime: `${OOXML}.spreadsheetml.sheet`,
    proof: { kind: "zip-ooxml", mainPartType: `${OOXML}.spreadsheetml.sheet.main+xml` },
    serving: "attachment",
    agentKind: null,
    label: "XLSX",
  },
  pptx: {
    mime: `${OOXML}.presentationml.presentation`,
    proof: { kind: "zip-ooxml", mainPartType: `${OOXML}.presentationml.presentation.main+xml` },
    serving: "attachment",
    agentKind: null,
    label: "PPTX",
  },
  csv: {
    mime: "text/csv",
    proof: { kind: "text" },
    serving: "attachment",
    agentKind: "csv",
    label: "CSV",
  },
  txt: {
    mime: "text/plain",
    proof: { kind: "text" },
    serving: "attachment",
    agentKind: "text",
    label: "TXT",
  },
  md: {
    mime: "text/markdown",
    proof: { kind: "text" },
    serving: "attachment",
    agentKind: "markdown",
    label: "MD",
  },
} as const satisfies Record<string, FileTypeEntry>

export type Extension = keyof typeof FILE_TYPES

// Formats d'une icône source (récupérée sur un site ou déposée par un agent), toujours rendus en PNG.
export const ICON_SOURCE_EXTENSIONS = [
  "png",
  "jpg",
  "webp",
  "gif",
  "svg",
  "ico",
] as const satisfies readonly Extension[]

export type IconSourceExtension = (typeof ICON_SOURCE_EXTENSIONS)[number]

export type MimeOf<E extends Extension> = (typeof FILE_TYPES)[E]["mime"]

export const mimeOf = <E extends Extension>(extension: E): MimeOf<E> => FILE_TYPES[extension].mime

// Un nom sans base (`.pdf`) n'a pas d'extension, comme un nom sans point.
const EXTENSION_PATTERN = /.\.([^./\\]+)$/

export const fileExtensionOf = (name: string): string | null =>
  EXTENSION_PATTERN.exec(name)?.[1]?.toLowerCase() ?? null

// `find` rend la valeur du sous-ensemble lui-même : le type se resserre sans cast.
export function extensionIn<const S extends readonly Extension[]>(
  subset: S,
  name: string,
): S[number] | null {
  const extension = fileExtensionOf(name)
  return subset.find((allowed) => allowed === extension) ?? null
}

export function mimeTypesOf<const S extends readonly Extension[]>(subset: S): MimeOf<S[number]>[] {
  return subset.map(mimeOf)
}

export const isImageExtension = (extension: Extension): boolean =>
  FILE_TYPES[extension].mime.startsWith("image/")

export const FILE_TYPE_MISMATCH_MESSAGE = "Le contenu du fichier ne correspond pas à son extension."

export const labelOf = (extension: Extension): string => FILE_TYPES[extension].label

// Mode de service d'un fichier : affiché (`inline`) ou téléchargé (`attachment`), selon le catalogue. L'en-tête est construit dans `src/server/file-serving.ts`.
export const servingOf = (extension: Extension): FileServing => FILE_TYPES[extension].serving
