import type { AssetExtension } from "@/lib/asset-content-types"

// Sous-ensemble de CONTENT_TYPE_MAP : pas de SVG, qui embarque du script et sert une pièce d'un tiers.
export const MISSION_DOCUMENT_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "pdf",
] as const satisfies readonly AssetExtension[]

export type MissionDocumentExtension = (typeof MISSION_DOCUMENT_EXTENSIONS)[number]

const EXTENSION_PATTERN = /\.([^./\\]+)$/

export function fileExtensionOf(filename: string): string | null {
  return EXTENSION_PATTERN.exec(filename)?.[1]?.toLowerCase() ?? null
}

export function missionDocumentExtensionOf(filename: string): MissionDocumentExtension | null {
  const extension = fileExtensionOf(filename)
  return MISSION_DOCUMENT_EXTENSIONS.find((allowed) => allowed === extension) ?? null
}
