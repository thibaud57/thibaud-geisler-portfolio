import type { Bytes } from "@/testing/upload"

export const utf8 = (text: string): Bytes => new TextEncoder().encode(text)

export const pdfBytes = (): Bytes => utf8("%PDF-1.7\n%%EOF")

/** Copie dont un seul bit change, à la position donnée. */
export const flipped = (bytes: Uint8Array, index: number): Uint8Array =>
  bytes.map((byte, position) => (position === index ? byte ^ 1 : byte))

export const pdfFile = (name: string): File => new File([pdfBytes()], name)

export const textBytes = (text = "date,montant\n2026-01-05,100\n"): Bytes => utf8(text)

export const svgBytes = (body = ""): Bytes =>
  utf8(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">${body}</svg>`)

/** En-tête ICO d'une image PNG intégrée de 1 px. */
export const icoBytes = (): Bytes =>
  new Uint8Array([0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 32, 0, 4, 0, 0, 0, 22, 0, 0, 0, 1, 2, 3, 4])
