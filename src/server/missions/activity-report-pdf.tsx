import "server-only"

import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage } from "@cantoo/pdf-lib"
import {
  Document,
  Font,
  // Renommé : la règle alt-text de Next vise tout composant `Image`, celui-ci produit un XObject PDF sans texte alternatif.
  Image as PdfImage,
  Link,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer"
import sharp from "sharp"

import type { CompanyToolKind } from "@/generated/prisma/client"
import { assertNever } from "@/lib/assert-never"
import { extensionIn } from "@/lib/file-types"
import type { ActivityReportId } from "@/lib/ids"
import { formatDayCount } from "@/lib/crm/opportunities"
import { formatMonthYear } from "@/lib/date-time"
import { logger } from "@/lib/logger"
import { depositedToolRows } from "@/lib/missions/activity-report-content"
import {
  MISSION_DOCUMENT_EXTENSIONS,
  type MissionDocumentExtension,
} from "@/lib/missions/document-files"
import {
  bodySectionOf,
  markdownToPdfBlocks,
  PRESENCE_HEADING,
  splitAtPresenceEnd,
  type BodySection,
  type PdfBlock,
  type PdfInline,
} from "@/lib/missions/activity-report-pdf-blocks"
import { expectedToolsFor } from "@/lib/missions/activity-reports"
import { missionClientIdOf, missionClientOf } from "@/lib/missions/missions"
import { prisma } from "@/lib/prisma"
import { getAssetObject } from "@/server/assets/buckets"

const log = logger.child({ route: "/admin/api/activity-reports/[id]/pdf" })

// `kind` : type courant de l'outil, null pour un outil retiré.
interface ReadableAttachment {
  readonly label: string
  readonly kind: CompanyToolKind | null
  readonly extension: MissionDocumentExtension
  readonly bytes: Uint8Array
}

// La clé porte l'extension prouvée au dépôt : une autre est une incohérence, rendue en page d'avertissement sans lire l'objet.
interface UnreadableAttachment {
  readonly label: string
  readonly kind: CompanyToolKind | null
  readonly extension: null
}

export type PdfAttachment = ReadableAttachment | UnreadableAttachment

export interface ActivityReportPdfData {
  readonly reportId: ActivityReportId
  readonly month: Date
  readonly clientName: string
  readonly missionTitle: string
  readonly consultantName: string
  readonly documentReference: string | null
  readonly workedDays: number
  readonly content: string | null
  readonly attachments: readonly PdfAttachment[]
}

export async function loadActivityReportPdfData(
  id: ActivityReportId,
): Promise<ActivityReportPdfData | null> {
  const report = await prisma.activityReport.findUnique({
    where: { id },
    select: {
      month: true,
      workedDays: true,
      content: true,
      opportunity: {
        select: {
          title: true,
          clientId: true,
          intermediaryId: true,
          client: { select: { name: true } },
          intermediary: { select: { name: true } },
        },
      },
      phase: { select: { contractorId: true, document: { select: { reference: true } } } },
      documents: {
        select: {
          id: true,
          toolId: true,
          toolName: true,
          fileKey: true,
          fileName: true,
          size: true,
        },
      },
    },
  })
  if (!report) return null

  const clientName = missionClientOf(report.opportunity)?.name
  if (clientName === undefined) throw new Error(`CRA ${id} sans client de mission`)

  const missionClientId = missionClientIdOf(report.opportunity)
  const [tools, owner] = await Promise.all([
    prisma.companyTool.findMany({
      where: {
        companyId: {
          in: [missionClientId, report.phase.contractorId].filter(
            (companyId) => companyId !== null,
          ),
        },
      },
      orderBy: { position: "asc" },
      select: {
        id: true,
        name: true,
        kind: true,
        companyId: true,
        company: { select: { name: true } },
      },
    }),
    prisma.company.findFirstOrThrow({
      where: { types: { has: "MA_SOCIETE" } },
      select: { name: true, legalEntity: { select: { name: true } } },
    }),
  ])

  // Un relevé manquant n'a pas de page : seuls les relevés déposés sortent des lignes.
  const deposited = depositedToolRows(
    expectedToolsFor(tools, missionClientId, [report.phase.contractorId]).map((tool) => ({
      id: tool.id,
      name: tool.name,
      kind: tool.kind,
      companyName: tool.company.name,
    })),
    report.documents,
  )
  const attachments = await Promise.all(
    deposited.map(async ({ row }): Promise<PdfAttachment> => {
      const extension = extensionIn(MISSION_DOCUMENT_EXTENSIONS, row.fileKey)
      const base = { label: row.label, kind: row.toolKind }
      if (extension === null) return { ...base, extension }
      return { ...base, extension, bytes: await readObject(row.fileKey) }
    }),
  )

  return {
    reportId: id,
    month: report.month,
    clientName,
    missionTitle: report.opportunity.title,
    consultantName: owner.legalEntity?.name ?? owner.name,
    documentReference: report.phase.document?.reference ?? null,
    workedDays: report.workedDays,
    content: report.content,
    attachments,
  }
}

async function readObject(fileKey: string): Promise<Uint8Array> {
  const object = await getAssetObject(fileKey)
  if (!object.Body) throw new Error(`Objet R2 sans corps : ${fileKey}`)
  return object.Body.transformToByteArray()
}

const FONTS_DIR = join(process.cwd(), "src", "lib", "seo", "fonts")
const FONT_FAMILY = "Geist"
const SEMI_BOLD = 600

const PALETTE = {
  text: "#18181b",
  muted: "#52525b",
  border: "#d4d4d8",
  link: "#1d4ed8",
} as const

const styles = StyleSheet.create({
  page: {
    fontFamily: FONT_FAMILY,
    fontSize: 10,
    lineHeight: 1.45,
    color: PALETTE.text,
    paddingTop: 48,
    paddingHorizontal: 48,
    // Réserve la zone du pied de page, posé après coup sur toutes les pages.
    paddingBottom: 64,
  },
  title: { fontSize: 22, fontWeight: SEMI_BOLD },
  month: { fontSize: 13, color: PALETTE.muted, marginTop: 8 },
  facts: {
    marginTop: 18,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: PALETTE.border,
  },
  fact: { flexDirection: "row", paddingVertical: 2 },
  factLabel: { width: 110, color: PALETTE.muted },
  factValue: { flex: 1 },
  heading1: { fontSize: 15, fontWeight: SEMI_BOLD, marginTop: 18, marginBottom: 6 },
  heading2: { fontSize: 12.5, fontWeight: SEMI_BOLD, marginTop: 12, marginBottom: 4 },
  heading3: { fontSize: 11, fontWeight: SEMI_BOLD, marginTop: 8, marginBottom: 3 },
  paragraph: { marginBottom: 6 },
  item: { flexDirection: "row", marginBottom: 3 },
  bullet: { width: 12 },
  itemText: { flex: 1 },
  bold: { fontWeight: SEMI_BOLD },
  italic: { fontStyle: "italic" },
  link: { color: PALETTE.link, textDecoration: "underline" },
  capture: { marginBottom: 10 },
  captureLabel: { fontSize: 9, color: PALETTE.muted, marginBottom: 4 },
  captureImage: { borderWidth: 1, borderColor: PALETTE.border },
})

// `Font.register` est global : une seule déclaration par process.
let fontsReady: Promise<void> | null = null

const FONT_FILES = [
  { file: "Geist-Regular.ttf", fontWeight: 400, fontStyle: "normal" },
  { file: "Geist-SemiBold.ttf", fontWeight: SEMI_BOLD, fontStyle: "normal" },
  { file: "Geist-Italic.ttf", fontWeight: 400, fontStyle: "italic" },
  { file: "Geist-SemiBoldItalic.ttf", fontWeight: SEMI_BOLD, fontStyle: "italic" },
] as const

async function loadFonts(): Promise<void> {
  const fonts = await Promise.all(
    FONT_FILES.map(async ({ file, fontWeight, fontStyle }) => ({
      src: `data:font/ttf;base64,${(await readFile(join(FONTS_DIR, file))).toString("base64")}`,
      fontWeight,
      fontStyle,
    })),
  )
  Font.register({ family: FONT_FAMILY, fonts })
  // Les motifs de césure de react-pdf sont anglais : un mot français serait coupé n'importe où.
  Font.registerHyphenationCallback((word) => [word])
}

function registerFonts(): Promise<void> {
  // Un échec de lecture ne doit pas empoisonner les appels suivants : la promesse rejetée n'est pas gardée.
  return (fontsReady ??= loadFonts().catch((err: unknown) => {
    fontsReady = null
    throw err
  }))
}

function Inlines({ inlines }: { inlines: readonly PdfInline[] }) {
  return inlines.map((inline, index) => {
    const style = [
      inline.bold ? styles.bold : {},
      inline.italic ? styles.italic : {},
      inline.href ? styles.link : {},
    ]
    return inline.href ? (
      <Link key={index} src={inline.href} style={style}>
        {inline.text}
      </Link>
    ) : (
      <Text key={index} style={style}>
        {inline.text}
      </Text>
    )
  })
}

const HEADING_STYLES = { 1: styles.heading1, 2: styles.heading2, 3: styles.heading3 } as const

function Block({ block }: { block: PdfBlock }) {
  switch (block.kind) {
    case "heading":
      return (
        <Text style={HEADING_STYLES[block.level]} minPresenceAhead={48}>
          {block.text}
        </Text>
      )
    case "paragraph":
      return (
        <Text style={styles.paragraph}>
          <Inlines inlines={block.inlines} />
        </Text>
      )
    case "list":
      return (
        <View style={styles.paragraph}>
          {block.items.map((item, index) => (
            <View key={index} style={styles.item} wrap={false}>
              <Text style={styles.bullet}>•</Text>
              <Text style={styles.itemText}>
                <Inlines inlines={item} />
              </Text>
            </View>
          ))}
        </View>
      )
    default:
      return block satisfies never
  }
}

// Capture du corps, décodée et à sa taille de rendu.
interface BodyCapture {
  readonly label: string
  readonly data: Buffer
  readonly format: "png" | "jpg"
  readonly width: number
  readonly height: number
}

interface BodyCaptures {
  readonly presence: readonly BodyCapture[]
  readonly temps: readonly BodyCapture[]
}

const TIME_SPENT_HEADING = "Temps passé"

// Une capture ne se coupe jamais entre deux pages : trop haute, elle passe entière à la suivante.
function Capture({ capture }: { capture: BodyCapture }) {
  return (
    <View style={styles.capture} wrap={false}>
      <Text style={styles.captureLabel}>{capture.label}</Text>
      <PdfImage
        src={{ data: capture.data, format: capture.format }}
        style={[styles.captureImage, { width: capture.width, height: capture.height }]}
      />
    </View>
  )
}

// Un titre posé par le PDF suit sa première capture à la page suivante : `minPresenceAhead` ne réserve que 48 pt derrière lui.
function CaptureSection({
  heading,
  captures,
}: {
  heading: string | null
  captures: readonly BodyCapture[]
}) {
  const [first, ...rest] = captures
  if (first === undefined) return null
  return (
    <>
      <View wrap={false}>
        {heading === null ? null : <Block block={{ kind: "heading", level: 1, text: heading }} />}
        <Capture capture={first} />
      </View>
      {rest.map((capture, index) => (
        <Capture key={index} capture={capture} />
      ))}
    </>
  )
}

function ReportBody({ content, captures }: { content: string | null; captures: BodyCaptures }) {
  const { before, after, hasPresence } = splitAtPresenceEnd(markdownToPdfBlocks(content ?? ""))
  return (
    <>
      {before.map((block, index) => (
        <Block key={`before-${index}`} block={block} />
      ))}
      {/* Sans section « Présence » dans le contenu, les captures de présence ouvrent le corps sous leur propre titre. */}
      <CaptureSection
        heading={hasPresence ? null : PRESENCE_HEADING}
        captures={captures.presence}
      />
      <CaptureSection heading={TIME_SPENT_HEADING} captures={captures.temps} />
      {after.map((block, index) => (
        <Block key={`after-${index}`} block={block} />
      ))}
    </>
  )
}

function ReportDocument({
  data,
  captures,
}: {
  data: ActivityReportPdfData
  captures: BodyCaptures
}) {
  const facts = [
    ["Client", data.clientName],
    ["Mission", data.missionTitle],
    ["Consultant", data.consultantName],
    ...(data.documentReference === null ? [] : [["Référence", data.documentReference]]),
    ["Jours travaillés", formatDayCount(data.workedDays)],
  ] as const

  return (
    <Document title={`CRA ${formatMonthYear(data.month)} · ${data.clientName}`} language="fr-FR">
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>Compte-rendu d&apos;activité</Text>
        <Text style={styles.month}>{formatMonthYear(data.month)}</Text>
        <View style={styles.facts}>
          {facts.map(([label, value]) => (
            <View key={label} style={styles.fact} wrap={false}>
              <Text style={styles.factLabel}>{label}</Text>
              <Text style={styles.factValue}>{value}</Text>
            </View>
          ))}
        </View>
        <ReportBody content={data.content} captures={captures} />
      </Page>
    </Document>
  )
}

const A4 = { width: 595.28, height: 841.89 } as const
// Largeur du texte du corps (marges de `styles.page`).
const BODY_WIDTH = A4.width - 2 * 48
// Hauteur d'une capture : celle de la page sous ses marges, moins sa légende et un titre qui la précéderait.
const CAPTURE_MAX_HEIGHT = 600

type CaptureFormat = BodyCapture["format"]

// Une WebP passe en PNG, react-pdf n'embarquant que PNG et JPEG. Le décodage complet d'une PNG ou d'une JPEG écarte une capture que le rendu ne lirait pas.
async function normalizedCapture(
  bytes: Uint8Array,
  embedding: PdfEmbedding,
): Promise<{ data: Buffer; format: CaptureFormat; width: number; height: number } | null> {
  switch (embedding) {
    case "via-sharp": {
      const { data, info } = await sharp(bytes).png().toBuffer({ resolveWithObject: true })
      return { data, format: "png", width: info.width, height: info.height }
    }
    case "native-png":
    case "native-jpeg": {
      const { info } = await sharp(bytes).raw().toBuffer({ resolveWithObject: true })
      return {
        data: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        format: embedding === "native-jpeg" ? "jpg" : "png",
        width: info.width,
        height: info.height,
      }
    }
    case "pages":
      return null
    default:
      return assertNever(embedding)
  }
}

const CAPTURE_UNREADABLE_EVENT = "activity_report_pdf:capture_unreadable"

// Une capture illisible quitte le corps pour l'annexe, qui la relit et pose sa page d'avertissement.
async function decodeCapture(
  attachment: ReadableAttachment,
  reportId: ActivityReportId,
): Promise<BodyCapture | null> {
  const normalized = await normalizedCapture(
    attachment.bytes,
    PDF_EMBEDDING[attachment.extension],
  ).catch((err: unknown) => {
    log.warn({ err, event: CAPTURE_UNREADABLE_EVENT, reportId, tool: attachment.label })
    return null
  })
  if (normalized === null) return null
  const scale = Math.min(BODY_WIDTH / normalized.width, CAPTURE_MAX_HEIGHT / normalized.height)
  return {
    label: attachment.label,
    data: normalized.data,
    format: normalized.format,
    width: normalized.width * scale,
    height: normalized.height * scale,
  }
}

// Captures de présence et de temps décodées pour le corps ; le reste, et toute capture illisible, part en annexe dans l'ordre des outils.
async function splitAttachments(
  attachments: readonly PdfAttachment[],
  reportId: ActivityReportId,
): Promise<{
  readonly captures: BodyCaptures
  readonly annex: readonly PdfAttachment[]
}> {
  const entries = await Promise.all(
    attachments.map(async (attachment) => {
      if (attachment.extension === null) return { attachment, section: null, capture: null }
      const section = bodySectionOf({
        kind: attachment.kind,
        isImage: PDF_EMBEDDING[attachment.extension] !== "pages",
      })
      return {
        attachment,
        section,
        capture: section === null ? null : await decodeCapture(attachment, reportId),
      }
    }),
  )
  const capturesOf = (section: BodySection) =>
    entries.flatMap((entry) => (entry.section === section && entry.capture ? [entry.capture] : []))
  return {
    captures: { presence: capturesOf("presence"), temps: capturesOf("temps") },
    annex: entries.flatMap(({ attachment, capture }) => (capture ? [] : [attachment])),
  }
}

// Marge de l'image : assez haute pour ne jamais toucher le pied de page.
const ATTACHMENT_MARGIN = 56

const ATTACHMENT_UNREADABLE_EVENT = "activity_report_pdf:attachment_unreadable"

// Un relevé chiffré ou corrompu ne fait pas échouer l'export : seul le décodage par sharp ou pdf-lib est rattrapé, sa page devient un avertissement.
async function decodeOrWarn<T>(
  attachment: PdfAttachment,
  reportId: ActivityReportId,
  decode: () => Promise<T>,
): Promise<T | null> {
  try {
    return await decode()
  } catch (err) {
    log.warn({
      err,
      event: ATTACHMENT_UNREADABLE_EVENT,
      reportId,
      tool: attachment.label,
    })
    return null
  }
}

// Le pied de page et la page d'avertissement n'embarquent que les polices standard du PDF : un caractère hors de leur jeu (nom de client non latin) fait lever `drawText`.
interface PageFont {
  readonly font: PDFFont
  readonly encodable: (text: string) => string
}

async function embedPageFont(target: PDFDocument): Promise<PageFont> {
  const font = await target.embedFont(StandardFonts.Helvetica)
  const supported = new Set(font.getCharacterSet())
  return {
    font,
    encodable: (text) =>
      Array.from(text)
        .filter((char) => supported.has(char.codePointAt(0) ?? -1))
        .join(""),
  }
}

function appendUnreadablePage(
  target: PDFDocument,
  attachment: PdfAttachment,
  { font, encodable }: PageFont,
): void {
  const page = target.addPage([A4.width, A4.height])
  const message = encodable(`Relevé ${attachment.label} illisible : à joindre à part`)
  page.drawText(message, {
    x: (A4.width - font.widthOfTextAtSize(message, 14)) / 2,
    y: A4.height / 2,
    size: 14,
    font,
    color: rgb(0.2, 0.2, 0.22),
  })
}

type PdfEmbedding = "native-png" | "native-jpeg" | "via-sharp" | "pages"

const PDF_EMBEDDING: Record<MissionDocumentExtension, PdfEmbedding> = {
  png: "native-png",
  jpg: "native-jpeg",
  jpeg: "native-jpeg",
  webp: "via-sharp",
  pdf: "pages",
}

function imageEmbedder(
  target: PDFDocument,
  attachment: ReadableAttachment,
  embedding: Exclude<PdfEmbedding, "pages">,
): () => Promise<PDFImage> {
  switch (embedding) {
    case "native-png":
      return () => target.embedPng(attachment.bytes)
    case "native-jpeg":
      return () => target.embedJpg(attachment.bytes)
    // pdf-lib n'embarque que PNG et JPEG.
    case "via-sharp":
      return async () => target.embedPng(await sharp(attachment.bytes).png().toBuffer())
    default:
      return assertNever(embedding)
  }
}

async function appendImage(
  target: PDFDocument,
  attachment: ReadableAttachment,
  embedding: Exclude<PdfEmbedding, "pages">,
  reportId: ActivityReportId,
  pageFont: PageFont,
): Promise<void> {
  const image = await decodeOrWarn(
    attachment,
    reportId,
    imageEmbedder(target, attachment, embedding),
  )
  if (image === null) {
    appendUnreadablePage(target, attachment, pageFont)
    return
  }

  const { width, height } = image.scaleToFit(
    A4.width - 2 * ATTACHMENT_MARGIN,
    A4.height - 2 * ATTACHMENT_MARGIN,
  )
  const page = target.addPage([A4.width, A4.height])
  page.drawImage(image, {
    x: (A4.width - width) / 2,
    y: (A4.height - height) / 2,
    width,
    height,
  })
}

async function appendPdf(
  target: PDFDocument,
  attachment: ReadableAttachment,
  reportId: ActivityReportId,
  pageFont: PageFont,
): Promise<void> {
  const copied = await decodeOrWarn(attachment, reportId, async () => {
    const source = await PDFDocument.load(attachment.bytes)
    return target.copyPages(source, source.getPageIndices())
  })
  if (copied === null) {
    appendUnreadablePage(target, attachment, pageFont)
    return
  }
  copied.forEach((page) => target.addPage(page))
}

const FOOTER_SIZE = 8
const FOOTER_BASELINE = 24
const FOOTER_SIDE_MARGIN = 48
const FOOTER_COLOR = rgb(0.32, 0.32, 0.36)

function drawFooters(
  target: PDFDocument,
  caption: string,
  attachmentLabels: readonly (string | null)[],
  { font, encodable }: PageFont,
): void {
  const pages = target.getPages()
  pages.forEach((page, index) => {
    const label = attachmentLabels[index]
    const left = encodable(label ? `Relevé : ${label} · ${caption}` : caption)
    const right = `${index + 1} / ${pages.length}`
    const { width } = page.getSize()
    page.drawText(left, {
      x: FOOTER_SIDE_MARGIN,
      y: FOOTER_BASELINE,
      size: FOOTER_SIZE,
      font,
      color: FOOTER_COLOR,
    })
    page.drawText(right, {
      x: width - FOOTER_SIDE_MARGIN - font.widthOfTextAtSize(right, FOOTER_SIZE),
      y: FOOTER_BASELINE,
      size: FOOTER_SIZE,
      font,
      color: FOOTER_COLOR,
    })
  })
}

export async function renderActivityReportPdf(data: ActivityReportPdfData): Promise<Uint8Array> {
  const [{ captures, annex }] = await Promise.all([
    splitAttachments(data.attachments, data.reportId),
    registerFonts(),
  ])
  const result = await PDFDocument.load(
    await renderToBuffer(<ReportDocument data={data} captures={captures} />),
  )
  const pageFont = await embedPageFont(result)

  const pageLabels: (string | null)[] = Array.from({ length: result.getPageCount() }, () => null)
  for (const attachment of annex) {
    const pagesBefore = result.getPageCount()
    if (attachment.extension === null) {
      log.warn({
        event: ATTACHMENT_UNREADABLE_EVENT,
        reportId: data.reportId,
        tool: attachment.label,
      })
      appendUnreadablePage(result, attachment, pageFont)
    } else {
      const embedding = PDF_EMBEDDING[attachment.extension]
      if (embedding === "pages") {
        await appendPdf(result, attachment, data.reportId, pageFont)
      } else {
        await appendImage(result, attachment, embedding, data.reportId, pageFont)
      }
    }
    pageLabels.push(
      ...Array.from({ length: result.getPageCount() - pagesBefore }, () => attachment.label),
    )
  }

  drawFooters(
    result,
    `CRA ${formatMonthYear(data.month)} · ${data.clientName}`,
    pageLabels,
    pageFont,
  )
  const bytes = await result.save()
  log.info({
    event: "activity_report_pdf:rendered",
    reportId: data.reportId,
    pages: result.getPageCount(),
    attachments: data.attachments.length,
  })
  return bytes
}
