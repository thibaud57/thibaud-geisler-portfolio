import "server-only"

import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { GetObjectCommand } from "@aws-sdk/client-s3"
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage } from "@cantoo/pdf-lib"
import {
  Document,
  Font,
  Link,
  Page,
  renderToBuffer,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer"
import sharp from "sharp"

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
  markdownToPdfBlocks,
  type PdfBlock,
  type PdfInline,
} from "@/lib/missions/activity-report-pdf-blocks"
import { expectedToolsFor } from "@/lib/missions/activity-reports"
import { missionClientIdOf } from "@/lib/missions/missions"
import { prisma } from "@/lib/prisma"
import { adminR2, R2_ADMIN_BUCKET } from "@/lib/r2"

const log = logger.child({ route: "/admin/api/activity-reports/[id]/pdf" })

interface ReadableAttachment {
  readonly label: string
  readonly extension: MissionDocumentExtension
  readonly bytes: Uint8Array
}

// La clé est construite sur l'extension prouvée au dépôt : une autre est une incohérence, rendue en page d'avertissement sans lire l'objet.
interface UnreadableAttachment {
  readonly label: string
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

  const clientName = (report.opportunity.client ?? report.opportunity.intermediary)?.name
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
      select: { id: true, name: true, companyId: true, company: { select: { name: true } } },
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
      companyName: tool.company.name,
    })),
    report.documents,
  )
  const attachments = await Promise.all(
    deposited.map(async ({ row }): Promise<PdfAttachment> => {
      const extension = extensionIn(MISSION_DOCUMENT_EXTENSIONS, row.fileKey)
      if (extension === null) return { label: row.label, extension }
      return { label: row.label, extension, bytes: await readObject(row.fileKey) }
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
  const object = await adminR2.send(new GetObjectCommand({ Bucket: R2_ADMIN_BUCKET, Key: fileKey }))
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

function ReportDocument({ data }: { data: ActivityReportPdfData }) {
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
        {markdownToPdfBlocks(data.content ?? "").map((block, index) => (
          <Block key={index} block={block} />
        ))}
      </Page>
    </Document>
  )
}

const A4 = { width: 595.28, height: 841.89 } as const
// Marge de l'image : assez haute pour ne jamais toucher le pied de page.
const ATTACHMENT_MARGIN = 56

const ATTACHMENT_UNREADABLE_EVENT = "activity_report_pdf:attachment_unreadable"

// Un relevé chiffré ou corrompu ne doit pas faire échouer l'export : seul le décodage par sharp ou pdf-lib est rattrapé, sa page devient un avertissement.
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

// Image posée telle quelle, convertie par sharp, ou pages de PDF recopiées.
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
  await registerFonts()
  const result = await PDFDocument.load(await renderToBuffer(<ReportDocument data={data} />))
  const pageFont = await embedPageFont(result)

  // Les relevés s'assemblent l'un après l'autre : chaque page ajoutée dépend de l'ordre des précédentes.
  const pageLabels: (string | null)[] = Array.from({ length: result.getPageCount() }, () => null)
  for (const attachment of data.attachments) {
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
