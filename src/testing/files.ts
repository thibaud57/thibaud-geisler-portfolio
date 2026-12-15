import { crc32, deflateRawSync } from "node:zlib"

import type { Bytes } from "@/testing/upload"

export const utf8 = (text: string): Bytes => new TextEncoder().encode(text)

const u16 = (value: number): Buffer => {
  const buffer = Buffer.alloc(2)
  buffer.writeUInt16LE(value)
  return buffer
}

const u32 = (value: number): Buffer => {
  const buffer = Buffer.alloc(4)
  buffer.writeUInt32LE(value)
  return buffer
}

interface ZipEntry {
  readonly name: string
  readonly content: string | Uint8Array
  // Sans compression : la taille de l'entrée reste celle de son contenu.
  readonly stored?: boolean
}

/** Archive ZIP minimale (entrées compressées en deflate), écrite à la main pour ne dépendre d'aucune lib. */
export function zipOf(entries: readonly ZipEntry[]): Bytes {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const { name, content, stored = false } of entries) {
    const raw = Buffer.from(content)
    const packed = stored ? raw : deflateRawSync(raw)
    const nameBytes = Buffer.from(name, "utf8")
    const shared = [
      u16(20),
      u16(0),
      u16(stored ? 0 : 8),
      u16(0),
      u16(0),
      u32(crc32(raw)),
      u32(packed.length),
      u32(raw.length),
      u16(nameBytes.length),
      u16(0),
    ]
    const local = Buffer.concat([u32(0x04034b50), ...shared, nameBytes, packed])
    centrals.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        ...shared,
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        nameBytes,
      ]),
    )
    locals.push(local)
    offset += local.length
  }
  const centralDirectory = Buffer.concat(centrals)
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(centralDirectory.length),
    u32(offset),
    u16(0),
  ])
  return new Uint8Array(Buffer.concat([...locals, centralDirectory, end]))
}

const MAIN_PARTS = {
  docx: {
    path: "/word/document.xml",
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml",
  },
  xlsx: {
    path: "/xl/workbook.xml",
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml",
  },
  pptx: {
    path: "/ppt/presentation.xml",
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml",
  },
} as const

const ooxmlParts = (format: keyof typeof MAIN_PARTS): readonly ZipEntry[] => {
  const { path, type } = MAIN_PARTS[format]
  return [
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="${path}" ContentType="${type}"/></Types>`,
    },
    { name: path.slice(1), content: "<root/>" },
  ]
}

/**
 * Document Office minimal : un ZIP dont `[Content_Types].xml` déclare la partie principale de son format.
 * Avec `size`, une entrée de remplissage non compressée porte le fichier à cette taille exacte.
 */
export function ooxmlOf(format: keyof typeof MAIN_PARTS, size?: number): Bytes {
  const parts = ooxmlParts(format)
  if (size === undefined) return zipOf(parts)

  const withPadding = (length: number) =>
    zipOf([...parts, { name: "padding.bin", content: new Uint8Array(length), stored: true }])
  return withPadding(size - withPadding(0).byteLength)
}

export const pdfBytes = (): Bytes => utf8("%PDF-1.7\n%%EOF")

export const textBytes = (text = "date,montant\n2026-01-05,100\n"): Bytes => utf8(text)

export const svgBytes = (body = ""): Bytes =>
  utf8(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">${body}</svg>`)

/** En-tête ICO d'une image PNG intégrée de 1 px. */
export const icoBytes = (): Bytes =>
  new Uint8Array([0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 32, 0, 4, 0, 0, 0, 22, 0, 0, 0, 1, 2, 3, 4])
