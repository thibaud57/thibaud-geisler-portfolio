import { markdownTextOf } from "@/lib/markdown-text"
import { fail, ok, type DomainResult } from "@/server/result"

import {
  ACTIVITY_REPORT_TEMPLATE,
  insertWeekSection,
  monthWorkWeeks,
} from "./activity-report-content"

// `heading` sans les `#` : une section `#` du gabarit ou une sous-section « Semaine <n> … ».
export interface ReportSection {
  readonly heading: string
  readonly content: string
}

export type ReportSectionError = { code: "section_not_found" } | { code: "week_not_in_month" }

const withoutHashes = (heading: string): string => heading.replace(/^#+\s*/, "").trim()

// Le texte qui suit le numéro est ignoré : le titre écrit est celui de `weekHeading`.
const weekNumberOf = (heading: string): number | null => {
  const number = /^Semaine (\d+)\b/.exec(heading)?.[1]
  return number === undefined ? null : Number(number)
}

// Le gabarit titre ses sections par un emoji que l'outil dit facultatif : la comparaison l'ignore.
const sectionKey = (line: string): string =>
  markdownTextOf(line.trimEnd())
    .replace(/^#\s+/, "")
    .replace(/^[^\p{L}\p{N}]+/u, "")

function replaceTopLevelSection(
  content: string,
  heading: string,
  body: string,
): DomainResult<string, ReportSectionError> {
  const lines = content.split("\n")
  const wanted = sectionKey(`# ${heading}`)
  const start = lines.findIndex((line) => line.startsWith("# ") && sectionKey(line) === wanted)
  const title = lines[start]
  if (title === undefined) return fail({ code: "section_not_found" })

  const next = lines.findIndex((line, index) => index > start && line.startsWith("# "))
  const block = body === "" ? [title, ""] : [title, "", ...body.split("\n"), ""]
  return ok(
    [...lines.slice(0, start), ...block, ...(next === -1 ? [] : lines.slice(next))].join("\n"),
  )
}

export function replaceReportSection(
  content: string | null,
  section: ReportSection,
  month: Date,
): DomainResult<string, ReportSectionError> {
  const base = content === null || content.trim() === "" ? ACTIVITY_REPORT_TEMPLATE : content
  const heading = withoutHashes(section.heading)

  const isoWeek = weekNumberOf(heading)
  if (isoWeek === null) return replaceTopLevelSection(base, heading, section.content)

  const week = monthWorkWeeks(month).find((candidate) => candidate.isoWeek === isoWeek)
  if (!week) return fail({ code: "week_not_in_month" })
  return ok(insertWeekSection(base, week, section.content))
}
