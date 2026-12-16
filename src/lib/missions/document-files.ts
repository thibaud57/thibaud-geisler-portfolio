import type { Extension } from "@/lib/file-types"

// Relevés de CRA et pièces contractuelles : pas de SVG, qui embarque du script et sert une pièce d'un tiers.
export const MISSION_DOCUMENT_EXTENSIONS = [
  "png",
  "jpg",
  "jpeg",
  "webp",
  "pdf",
] as const satisfies readonly Extension[]

export type MissionDocumentExtension = (typeof MISSION_DOCUMENT_EXTENSIONS)[number]
