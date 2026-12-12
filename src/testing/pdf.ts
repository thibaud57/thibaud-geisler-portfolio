import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFStream,
  type PDFContext,
  type PDFObject,
} from "@cantoo/pdf-lib"
import sharp from "sharp"

const square = (channels: 3 | 4) =>
  sharp({
    create: { width: 120, height: 80, channels, background: { r: 30, g: 90, b: 160 } },
  })

export async function fixturePng(): Promise<Uint8Array> {
  return new Uint8Array(await square(3).png().toBuffer())
}

export async function fixtureJpeg(): Promise<Uint8Array> {
  return new Uint8Array(await square(3).jpeg().toBuffer())
}

export async function fixtureWebp(): Promise<Uint8Array> {
  return new Uint8Array(await square(3).webp().toBuffer())
}

export async function fixturePdf(pages: number): Promise<Uint8Array> {
  const document = await PDFDocument.create()
  Array.from({ length: pages }, () => document.addPage())
  return document.save()
}

const streamBytes = (stream: PDFStream): Uint8Array =>
  stream instanceof PDFRawStream ? decodePDFRawStream(stream).decode() : stream.getContents()

function pageContents(context: PDFContext, contents: PDFObject | undefined): Uint8Array[] {
  if (contents instanceof PDFArray) {
    return contents.asArray().flatMap((entry) => pageContents(context, context.lookup(entry)))
  }
  return contents instanceof PDFStream ? [streamBytes(contents)] : []
}

/**
 * Textes de chaque page posés par `drawText` en police standard (pied de page, page d'avertissement) :
 * les chaînes hexadécimales `<…> Tj` du flux, lues en Latin-1. Le corps rendu par react-pdf, en police
 * embarquée, y apparaît en codes de glyphes illisibles : on y cherche une chaîne, on ne le lit pas.
 */
export async function pdfPageTexts(bytes: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(bytes)
  return document.getPages().map((page) => {
    const source = pageContents(document.context, page.node.Contents())
      .map((chunk) => Buffer.from(chunk).toString("latin1"))
      .join("\n")
    return Array.from(source.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g))
      .map(([, hex]) => Buffer.from(hex ?? "", "hex").toString("latin1"))
      .join("\n")
  })
}

/** Noms PostScript des polices déclarées par les pages (préfixe de sous-ensemble compris). */
export async function pdfFontNames(bytes: Uint8Array): Promise<string[]> {
  const document = await PDFDocument.load(bytes)
  const names = document.getPages().flatMap((page) => {
    const fonts = page.node.Resources()?.lookupMaybe(PDFName.of("Font"), PDFDict)
    return (fonts?.values() ?? []).flatMap((font) => {
      const baseFont = document.context
        .lookup(font, PDFDict)
        .lookupMaybe(PDFName.of("BaseFont"), PDFName)
      return baseFont ? [baseFont.decodeText()] : []
    })
  })
  return [...new Set(names)]
}
