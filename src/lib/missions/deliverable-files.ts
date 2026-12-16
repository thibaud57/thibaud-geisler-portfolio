import type { Extension } from "@/lib/file-types"

export const DELIVERABLE_EXTENSIONS = [
  "pdf",
  "docx",
  "xlsx",
  "pptx",
  "csv",
  "txt",
  "md",
  "png",
  "jpg",
  "jpeg",
  "webp",
] as const satisfies readonly Extension[]

export type DeliverableExtension = (typeof DELIVERABLE_EXTENSIONS)[number]
