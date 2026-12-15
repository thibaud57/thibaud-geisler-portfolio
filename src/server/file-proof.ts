import "server-only"
import { inflateRawSync } from "node:zlib"
import sharp from "sharp"

import { assertNever } from "@/lib/assert-never"
import { MAX_FILE_BYTES } from "@/lib/file-limits"
import { FILE_TYPES, type Extension, type FileProof } from "@/lib/file-types"
import { type DomainResult, fail, ok } from "@/server/result"

// Seuls les octets reçus décident du type d'un fichier : son nom et le type annoncé (navigateur, en-tête HTTP, agent) ne prouvent rien.
const UTF8 = new TextDecoder()

// Les lecteurs PDF tolèrent des octets avant `%PDF-`, dans les 1024 premiers (ISO 32000).
const PDF_SIGNATURE = "%PDF-"
const PDF_SIGNATURE_WINDOW = 1024

// Borne la décompression de [Content_Types].xml : un petit ZIP ne doit pas gonfler en mémoire.
const CONTENT_TYPES_MAX_BYTES = 1024 * 1024

// sharp lève une Error générique sur des octets illisibles : rien ne la distingue d'un fichier d'un autre format.
async function sharpFormatOf(bytes: Uint8Array): Promise<string | null> {
  try {
    return (await sharp(bytes).metadata()).format
  } catch {
    return null
  }
}

// Un texte porte un octet NUL seulement en UTF-16, annoncé par son BOM : tout encodage 8 bits (UTF-8, Windows-1252 d'un CSV Excel français) passe.
const isUtf16WithBom = (bytes: Uint8Array): boolean =>
  (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)

const isText = (bytes: Uint8Array): boolean => isUtf16WithBom(bytes) || !bytes.includes(0)

// Prologue XML toléré avant la racine : déclaration, commentaires, doctype avec son éventuel sous-ensemble interne (le décodeur retire le BOM).
const SVG_PROLOGUE =
  /^(?:\s|<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^[>]*(?:\[[\s\S]*?\]\s*)?>)*/i
const SVG_ROOT = /^<svg[\s/>]/

// Borne la lecture : la racine `<svg>` suit un prologue court, le reste du fichier n'a pas à être décodé.
const SVG_PREFIX_BYTES = 64 * 1024

// Le SVG se prouve sur son texte, jamais en le rendant : rien du contenu n'est exécuté ni chargé.
function isSvg(bytes: Uint8Array): boolean {
  const text = UTF8.decode(bytes.subarray(0, SVG_PREFIX_BYTES))
  return SVG_ROOT.test(text.replace(/^\uFEFF/, "").replace(SVG_PROLOGUE, ""))
}

// En-tête ICONDIR : réservé 0, type 1 (icône), au moins une image.
const isIco = (bytes: Uint8Array): boolean =>
  bytes.length > 6 &&
  bytes[0] === 0 &&
  bytes[1] === 0 &&
  bytes[2] === 1 &&
  bytes[3] === 0 &&
  (bytes[4] !== 0 || bytes[5] !== 0)

const EOCD_SIGNATURE = 0x06054b50
const CENTRAL_SIGNATURE = 0x02014b50
const LOCAL_SIGNATURE = 0x04034b50
const EOCD_MIN_LENGTH = 22
const EOCD_SEARCH_WINDOW = 0xffff + EOCD_MIN_LENGTH
const STORED = 0
const DEFLATED = 8
const CONTENT_TYPES_PART = "[Content_Types].xml"

function endOfCentralDirectory(view: DataView): number | null {
  const lowest = Math.max(0, view.byteLength - EOCD_SEARCH_WINDOW)
  for (let offset = view.byteLength - EOCD_MIN_LENGTH; offset >= lowest; offset -= 1) {
    if (view.getUint32(offset, true) === EOCD_SIGNATURE) return offset
  }
  return null
}

// Lit le contenu de [Content_Types].xml par l'annuaire central du ZIP. Un dépassement de borne (RangeError)
// ou un flux deflate corrompu (code Z_*) est un ZIP illisible, pas une erreur du programme.
function contentTypesOf(bytes: Uint8Array): string | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.byteLength < EOCD_MIN_LENGTH || view.getUint32(0, true) !== LOCAL_SIGNATURE) return null

  const eocd = endOfCentralDirectory(view)
  if (eocd === null) return null

  let entry = view.getUint32(eocd + 16, true)
  for (let index = 0; index < view.getUint16(eocd + 10, true); index += 1) {
    if (view.getUint32(entry, true) !== CENTRAL_SIGNATURE) return null
    const method = view.getUint16(entry + 10, true)
    const packedSize = view.getUint32(entry + 20, true)
    const nameLength = view.getUint16(entry + 28, true)
    const extraLength = view.getUint16(entry + 30, true)
    const commentLength = view.getUint16(entry + 32, true)
    const localOffset = view.getUint32(entry + 42, true)

    if (
      nameLength === CONTENT_TYPES_PART.length &&
      UTF8.decode(bytes.subarray(entry + 46, entry + 46 + nameLength)) === CONTENT_TYPES_PART
    ) {
      if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) return null
      const dataStart =
        localOffset +
        30 +
        view.getUint16(localOffset + 26, true) +
        view.getUint16(localOffset + 28, true)
      const packed = bytes.subarray(dataStart, dataStart + packedSize)
      if (packed.length !== packedSize) return null
      if (method === STORED)
        return packedSize > CONTENT_TYPES_MAX_BYTES ? null : UTF8.decode(packed)
      if (method !== DEFLATED) return null
      return UTF8.decode(inflateRawSync(packed, { maxOutputLength: CONTENT_TYPES_MAX_BYTES }))
    }
    entry += 46 + nameLength + extraLength + commentLength
  }
  return null
}

const isZlibError = (err: unknown): boolean =>
  err instanceof Error && "code" in err && typeof err.code === "string" && err.code.startsWith("Z_")

function declaresMainPart(bytes: Uint8Array, mainPartType: string): boolean {
  try {
    const declared = contentTypesOf(bytes)
    return (
      declared !== null &&
      (declared.includes(`"${mainPartType}"`) || declared.includes(`'${mainPartType}'`))
    )
  } catch (err) {
    if (err instanceof RangeError || isZlibError(err)) return false
    throw err
  }
}

// Preuves hors sharp, sans E/S : bon marché, tentées avant lui.
function holdsWithoutSharp(
  bytes: Uint8Array,
  proof: Exclude<FileProof, { kind: "sharp" }>,
): boolean {
  switch (proof.kind) {
    case "pdf":
      return Buffer.from(bytes.subarray(0, PDF_SIGNATURE_WINDOW)).includes(PDF_SIGNATURE)
    case "zip-ooxml":
      return declaresMainPart(bytes, proof.mainPartType)
    case "text":
      return isText(bytes)
    case "svg":
      return isSvg(bytes)
    case "ico":
      return isIco(bytes)
    default:
      return assertNever(proof)
  }
}

/** Première extension du sous-ensemble que les octets prouvent, `null` sinon. */
export async function detectFileType<const S extends readonly Extension[]>(
  bytes: Uint8Array,
  candidates: S,
): Promise<S[number] | null> {
  const cheap = candidates.find((candidate) => {
    const proof = FILE_TYPES[candidate].proof
    return proof.kind !== "sharp" && holdsWithoutSharp(bytes, proof)
  })
  if (cheap !== undefined) return cheap

  // Un seul appel à sharp quel que soit le nombre de formats candidats.
  if (!candidates.some((candidate) => FILE_TYPES[candidate].proof.kind === "sharp")) return null
  const format = await sharpFormatOf(bytes)
  return (
    candidates.find((candidate) => {
      const proof = FILE_TYPES[candidate].proof
      return proof.kind === "sharp" && proof.format === format
    }) ?? null
  )
}

export async function proveFileType(bytes: Uint8Array, extension: Extension): Promise<boolean> {
  return (await detectFileType(bytes, [extension])) !== null
}

export type DepositError =
  { code: "file_empty" } | { code: "file_too_large" } | { code: "file_type_mismatch" }

/** Refus de taille, avant toute lecture : un dépôt vide ou au-delà du plafond n'a pas à être lu. */
export const depositSizeError = (size: number): DepositError | null =>
  size === 0 ? { code: "file_empty" } : size > MAX_FILE_BYTES ? { code: "file_too_large" } : null

/** Contrôle d'un dépôt, du plus bon marché au plus coûteux : vide, taille, lecture, preuve des octets. */
export async function checkDeposit(
  deposit: { readonly size: number; readonly read: () => Promise<Uint8Array> },
  extension: Extension,
): Promise<DomainResult<Uint8Array, DepositError>> {
  const refusal = depositSizeError(deposit.size)
  if (refusal !== null) return fail(refusal)

  const bytes = await deposit.read()
  return (await proveFileType(bytes, extension)) ? ok(bytes) : fail({ code: "file_type_mismatch" })
}
