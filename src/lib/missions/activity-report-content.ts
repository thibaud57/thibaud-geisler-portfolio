import { tz } from "@date-fns/tz"
import { getISOWeek } from "date-fns"

import type { CompanyToolKind } from "@/generated/prisma/client"
import { DAY_MS } from "@/lib/date-time"
import { markdownTextFor, markdownTextOf } from "@/lib/markdown-text"
import { monthBounds } from "@/lib/missions/phases"
import {
  deliverablesAdvancedInPeriod,
  notesInPeriod,
  type WorkstreamPeriodItems,
} from "@/lib/missions/workstreams"

// Titre de section tel que le PDF le retrouve, emoji retiré (`splitAtPresenceEnd`).
export const PRESENCE_HEADING = "Présence"

const PRESENCE_TITLE = `# 🗓️ ${PRESENCE_HEADING}`
const PERFORMED_TITLE = "# 📅 Prestations réalisées"
const PROGRESS_TITLE = "# 📈 Avancement"
const POINTS_TITLE = "# 🙋 Points & besoins"

export const ACTIVITY_REPORT_TEMPLATE = `${PRESENCE_TITLE}\n\nRécap : \n\n${PERFORMED_TITLE}\n\n${PROGRESS_TITLE}\n\n${POINTS_TITLE}\n`

export interface WorkWeek {
  readonly isoWeek: number
  readonly start: Date
  readonly end: Date
}

export type ReportToolRow =
  | {
      readonly kind: "deposited"
      readonly label: string
      readonly documentId: string
      // null : document d'un outil retiré, qui n'a plus d'outil attendu où se remplacer.
      readonly toolId: string | null
      // null : outil retiré, son type n'est plus connu.
      readonly toolKind: CompanyToolKind | null
      readonly fileKey: string
      readonly fileName: string
      readonly size: number
    }
  | {
      readonly kind: "missing"
      readonly label: string
      readonly toolId: string
      readonly toolKind: CompanyToolKind
    }

const twoDigits = (value: number): string => String(value).padStart(2, "0")

const UTC = tz("UTC")

export const isoWeekOf = (day: Date): number => getISOWeek(day, { in: UTC })

export function monthWorkWeeks(month: Date): WorkWeek[] {
  const { startDate, endDate } = monthBounds(month)
  const workDays = Array.from(
    { length: endDate.getUTCDate() },
    (_, index) =>
      new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), index + 1)),
  ).filter((day) => day.getUTCDay() !== 0 && day.getUTCDay() !== 6)

  return [...Map.groupBy(workDays, isoWeekOf)].map(([isoWeek, days]) => ({
    isoWeek,
    start: new Date(Math.min(...days.map((day) => day.getTime()))),
    end: new Date(Math.max(...days.map((day) => day.getTime()))),
  }))
}

export function weekHeading(week: WorkWeek): string {
  const from = twoDigits(week.start.getUTCDate())
  const to = twoDigits(week.end.getUTCDate())
  const month = twoDigits(week.end.getUTCMonth() + 1)
  return `Semaine ${week.isoWeek} : ${from} au ${to}/${month}`
}

// Les semaines d'un même mois : celles de fin d'année (52, 53) précèdent la semaine 1 en janvier et la suivent en décembre.
function chronologicalRank(isoWeek: number, monthIndex: number): number {
  if (monthIndex === 0 && isoWeek >= 52) return isoWeek - 100
  if (monthIndex === 11 && isoWeek === 1) return 100
  return isoWeek
}

const isBlank = (line: string): boolean => line.trim() === ""

// Une puce tient sur une ligne : un saut de ligne dans le texte ouvrirait un titre ou une section.
const singleLine = (text: string): string => text.replace(/\s+/g, " ").trim()

const bulletLine = (text: string): string => `- ${markdownTextFor(singleLine(text))}`

function withoutTrailingBlankLines(lines: readonly string[]): string[] {
  return lines.slice(0, lines.findLastIndex((line) => !isBlank(line)) + 1)
}

interface Section {
  readonly lines: readonly string[]
  readonly start: number
  readonly end: number
}

function findSection(lines: readonly string[], title: string): Section | null {
  const start = lines.findIndex((line) => markdownTextOf(line.trimEnd()) === title)
  if (start === -1) return null
  const next = lines.findIndex((line, index) => index > start && line.startsWith("# "))
  return { lines, start, end: next === -1 ? lines.length : next }
}

function locateSection(content: string, title: string): Section {
  const lines = content.split("\n")
  const found = findSection(lines, title)
  if (found) return found
  const kept = withoutTrailingBlankLines(lines)
  const base = kept.length === 0 ? [] : [...kept, ""]
  return { lines: [...base, title, ""], start: base.length, end: base.length + 2 }
}

interface WeekBlock {
  readonly isoWeek: number | null
  readonly start: number
  readonly end: number
}

// Une sous-section `##` court jusqu'à la suivante ; celles qui ne sont pas une semaine restent à leur place.
function weekBlocks({ lines, start, end }: Section): WeekBlock[] {
  const headings = Array.from({ length: end - start - 1 }, (_, index) => start + 1 + index).filter(
    (index) => lines[index]?.startsWith("## "),
  )
  return headings.map((heading, position) => ({
    isoWeek: headingWeekOf(lines[heading] ?? ""),
    start: heading,
    end: headings[position + 1] ?? end,
  }))
}

/** Numéro d'une ligne de titre `## Semaine <n>`, `null` pour toute autre ligne. */
export function headingWeekOf(line: string): number | null {
  const number = /^## Semaine (\d+)\b/.exec(line)?.[1]
  return number === undefined ? null : Number(number)
}

function weekBlockLines(week: WorkWeek, body: string): string[] {
  return body === ""
    ? [`## ${weekHeading(week)}`, ""]
    : [`## ${weekHeading(week)}`, "", ...body.split("\n"), ""]
}

export function insertWeekSection(content: string, week: WorkWeek, body: string): string {
  const section = locateSection(content, PERFORMED_TITLE)
  const { lines } = section
  const blocks = weekBlocks(section)
  const block = weekBlockLines(week, body)

  const same = blocks.find((candidate) => candidate.isoWeek === week.isoWeek)
  if (same) {
    return [...lines.slice(0, same.start), ...block, ...lines.slice(same.end)].join("\n")
  }

  const rank = (isoWeek: number): number => chronologicalRank(isoWeek, week.start.getUTCMonth())
  const next = blocks.find(
    (candidate) => candidate.isoWeek !== null && rank(candidate.isoWeek) > rank(week.isoWeek),
  )
  const at = next?.start ?? section.end
  const before = lines.slice(0, at)
  const spacer = isBlank(before.at(-1) ?? "") ? [] : [""]
  return [...before, ...spacer, ...block, ...lines.slice(at)].join("\n")
}

function writtenWeeks(content: string): ReadonlySet<number> {
  const section = findSection(content.split("\n"), PERFORMED_TITLE)
  const weeks = section ? weekBlocks(section).map((block) => block.isoWeek) : []
  return new Set(weeks.filter((isoWeek) => isoWeek !== null))
}

// « Avancé » = passé En cours ou Fait : les livrables filtrés par `deliverablesAdvancedInPeriod` n'ont que ces deux statuts.
function weekBody(week: WorkWeek, workstreams: readonly WorkstreamPeriodItems[]): string {
  // Le titre s'arrête au vendredi, mais une note du samedi ou du dimanche appartient à la même semaine ISO, dans la limite du mois.
  const sunday = new Date(week.end.getTime() + (7 - week.end.getUTCDay()) * DAY_MS)
  const { startDate: firstDayOfMonth, endDate: lastDayOfMonth } = monthBounds(week.start)
  // Le samedi ou le dimanche qui ouvre le mois n'a pas de semaine avant elle : elle revient à la première.
  const isFirstWeek = monthWorkWeeks(week.start)[0]?.isoWeek === week.isoWeek
  const period = {
    startDate: isFirstWeek ? firstDayOfMonth : week.start,
    endDate: sunday < lastDayOfMonth ? sunday : lastDayOfMonth,
  }
  return workstreams
    .flatMap((workstream) => [
      ...notesInPeriod(workstream.notes, period).map(
        (note) => `${workstream.title} : ${note.text}`,
      ),
      ...deliverablesAdvancedInPeriod(workstream.deliverables, period).map(
        (deliverable) =>
          `${workstream.title} : ${deliverable.label} (${deliverable.status === "FAIT" ? "livré" : "en cours"})`,
      ),
    ])
    .map(bulletLine)
    .join("\n")
}

function appendBullets(content: string, title: string, bullets: readonly string[]): string {
  const { lines, start, end } = locateSection(content, title)
  const head = withoutTrailingBlankLines(lines.slice(0, end))
  const spacer = head.length === start + 1 ? [""] : []
  return [...head, ...spacer, ...bullets.map(bulletLine), "", ...lines.slice(end)].join("\n")
}

// Un point se reconnaît à son texte exact sous « Points & besoins », lu sans l'encodage de l'éditeur.
function writtenPoints(content: string): ReadonlySet<string> {
  const section = findSection(content.split("\n"), POINTS_TITLE)
  const lines = section ? section.lines.slice(section.start + 1, section.end) : []
  return new Set(lines.map((line) => singleLine(markdownTextOf(line.replace(/^\s*[-*+]\s+/, "")))))
}

export function prefillActivityReportContent(
  content: string | null,
  input: {
    readonly month: Date
    readonly today: Date
    readonly workstreams: readonly WorkstreamPeriodItems[]
  },
): string {
  const { month, today, workstreams } = input
  const base = content === null || isBlank(content) ? ACTIVITY_REPORT_TEMPLATE : content

  const written = writtenWeeks(base)
  const withWeeks = monthWorkWeeks(month)
    .filter((week) => week.start <= today && !written.has(week.isoWeek))
    .reduce((acc, week) => insertWeekSection(acc, week, weekBody(week, workstreams)), base)

  // Le mois en cours s'arrête à la date du jour. Un point résolu au plus tard à cette borne n'est plus à traiter : il n'a pas sa place sous « Points & besoins ».
  const { endDate } = monthBounds(month)
  const bound = today < endDate ? today : endDate
  const known = writtenPoints(withWeeks)
  const missing = [
    ...new Set(
      workstreams.flatMap((workstream) =>
        workstream.openPoints
          .filter(
            (point) =>
              point.openedOn <= bound && (point.resolvedOn === null || point.resolvedOn > bound),
          )
          .map((point) => singleLine(point.text)),
      ),
    ),
  ].filter((text) => !known.has(text))

  return missing.length === 0 ? withWeeks : appendBullets(withWeeks, POINTS_TITLE, missing)
}

interface ExpectedToolInput {
  readonly id: string
  readonly name: string
  readonly kind: CompanyToolKind
  readonly companyName: string
}

interface DepositedDocumentInput {
  readonly id: string
  readonly toolId: string | null
  readonly toolName: string
  readonly fileKey: string
  readonly fileName: string
  readonly size: number
}

type DepositedRow = Extract<ReportToolRow, { kind: "deposited" }>

// Deux outils homonymes de deux entreprises se distinguent par leur entreprise.
export const toolLabelOf =
  (expectedTools: readonly ExpectedToolInput[]) =>
  (tool: ExpectedToolInput): string =>
    expectedTools.filter(({ name }) => name === tool.name).length > 1
      ? `${tool.name} · ${tool.companyName}`
      : tool.name

// Un document par outil attendu, puis ceux des outils retirés ; chaque ligne garde son document pour qui en lit plus que la ligne.
export function depositedToolRows<D extends DepositedDocumentInput>(
  expectedTools: readonly ExpectedToolInput[],
  documents: readonly D[],
): { readonly row: DepositedRow; readonly document: D }[] {
  const labelOf = toolLabelOf(expectedTools)
  const toDeposited = (document: D, label: string, tool: ExpectedToolInput | null) => ({
    row: {
      kind: "deposited",
      label,
      documentId: document.id,
      toolId: tool?.id ?? null,
      toolKind: tool?.kind ?? null,
      fileKey: document.fileKey,
      fileName: document.fileName,
      size: document.size,
    } satisfies DepositedRow,
    document,
  })

  const expectedIds = new Set(expectedTools.map((tool) => tool.id))
  const expectedRows = expectedTools.flatMap((tool) => {
    const document = documents.find((candidate) => candidate.toolId === tool.id)
    return document ? [toDeposited(document, labelOf(tool), tool)] : []
  })
  const removedToolRows = documents
    .filter((document) => document.toolId === null || !expectedIds.has(document.toolId))
    .map((document) => toDeposited(document, document.toolName, null))

  return [...expectedRows, ...removedToolRows]
}

export function reportToolRows(input: {
  readonly expectedTools: readonly ExpectedToolInput[]
  readonly documents: readonly DepositedDocumentInput[]
  readonly sent: boolean
}): ReportToolRow[] {
  const { expectedTools, documents, sent } = input
  const labelOf = toolLabelOf(expectedTools)
  const deposited = depositedToolRows(expectedTools, documents).map(({ row }) => row)

  const expectedRows = expectedTools.flatMap((tool): ReportToolRow[] => {
    const row = deposited.find((candidate) => candidate.toolId === tool.id)
    if (row) return [row]
    return sent
      ? []
      : [{ kind: "missing", label: labelOf(tool), toolId: tool.id, toolKind: tool.kind }]
  })
  const removedToolRows = deposited.filter((row) => row.toolId === null)

  return [...expectedRows, ...removedToolRows]
}

// Les lignes d'un CRA : un « manquant » n'existe que tant qu'il n'est pas envoyé.
export function reportRowsOf(report: {
  readonly expectedTools: readonly ExpectedToolInput[]
  readonly documents: readonly DepositedDocumentInput[]
  readonly sentAt: Date | null
}): ReportToolRow[] {
  return reportToolRows({
    expectedTools: report.expectedTools,
    documents: report.documents,
    sent: report.sentAt !== null,
  })
}
