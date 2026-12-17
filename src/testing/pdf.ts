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

interface Size {
  readonly width: number
  readonly height: number
}

const CAPTURE: Size = { width: 120, height: 80 }

const square = (channels: 3 | 4, { width, height }: Size = CAPTURE) =>
  sharp({
    create: { width, height, channels, background: { r: 30, g: 90, b: 160 } },
  })

export async function fixturePng(size: Size = CAPTURE): Promise<Uint8Array> {
  return new Uint8Array(await square(3, size).png().toBuffer())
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

/** Textes posés par `drawText` en police standard (chaînes `<…> Tj`, Latin-1) ; le corps react-pdf, en glyphes, y est illisible. */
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
  return [...new Set((await pdfPageFontNames(bytes)).flat())]
}

/** Noms PostScript des polices déclarées par chaque page. */
export async function pdfPageFontNames(bytes: Uint8Array): Promise<string[][]> {
  const document = await PDFDocument.load(bytes)
  return document.getPages().map((page) => {
    const fonts = page.node.Resources()?.lookupMaybe(PDFName.of("Font"), PDFDict)
    return (fonts?.values() ?? []).flatMap((font) => {
      const baseFont = document.context
        .lookup(font, PDFDict)
        .lookupMaybe(PDFName.of("BaseFont"), PDFName)
      return baseFont ? [baseFont.decodeText()] : []
    })
  })
}

/** Nombre d'images (XObject `Image`) posées sur chaque page. */
export async function pdfPageImageCounts(bytes: Uint8Array): Promise<number[]> {
  const document = await PDFDocument.load(bytes)
  return document.getPages().map((page) => {
    const xObjects = page.node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict)
    return (xObjects?.values() ?? []).filter((entry) => {
      const object = document.context.lookup(entry)
      return (
        object instanceof PDFStream &&
        object.dict.lookupMaybe(PDFName.of("Subtype"), PDFName) === PDFName.of("Image")
      )
    }).length
  })
}
