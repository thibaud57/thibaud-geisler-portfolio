import "server-only"
import sharp from "sharp"

import type { ImageUploadType, UploadContentType } from "./targets"

const PDF_SIGNATURE = new TextEncoder().encode("%PDF-")

// Le SVG est absent : sharp le lit mais il peut porter du script, il n'est jamais accepté au dépôt.
const IMAGE_TYPES: Readonly<Record<string, ImageUploadType>> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
}

const isPdf = (bytes: Uint8Array) => PDF_SIGNATURE.every((byte, index) => bytes[index] === byte)

// Le type annoncé par l'agent n'est jamais cru : seuls les octets reçus décident.
export async function detectFileType(bytes: Uint8Array): Promise<UploadContentType | null> {
  if (isPdf(bytes)) return "application/pdf"
  // sharp lève une Error générique sur des octets illisibles : rien ne la distingue d'un fichier d'un type inconnu.
  try {
    const { format } = await sharp(bytes).metadata()
    return IMAGE_TYPES[format] ?? null
  } catch {
    return null
  }
}
