import { keysOf } from "@/lib/keys-of"
import { fileExtensionOf } from "@/lib/missions/document-files"

// Table propre au livrable, distincte de CONTENT_TYPE_MAP (pièces contractuelles) : l'extension décide du type servi.
export const DELIVERABLE_FILE_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
} as const satisfies Record<string, string>

export type DeliverableExtension = keyof typeof DELIVERABLE_FILE_TYPES

export const DELIVERABLE_MAX_BYTES = 32 * 1024 * 1024

export function deliverableExtensionOf(filename: string): DeliverableExtension | null {
  const extension = fileExtensionOf(filename)
  return keysOf(DELIVERABLE_FILE_TYPES).find((allowed) => allowed === extension) ?? null
}
