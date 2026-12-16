import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"

import { replaceReportSection } from "./report-sections"

const PERFORMED = "# 📅 Prestations réalisées"
const PROGRESS = "# 📈 Avancement"
const POINTS = "# 🙋 Points & besoins"

const MARCH = isoDayToDate("2027-03-01")

const WEEK_9 = "## Semaine 9 : 01 au 05/03\n\n- Neuvième\n\n"
const WEEK_10 = "## Semaine 10 : 08 au 12/03\n\n- Dixième\n\n"
const WEEK_11 = "## Semaine 11 : 15 au 19/03\n\n- Onzième\n\n"

function reportWith(...weeks: string[]): string {
  return `# 🗓️ Présence\n\nRécap : \n\n${PERFORMED}\n\n${weeks.join("")}${PROGRESS}\n\nAvancé.\n\n${POINTS}\n`
}

function valueOf(result: ReturnType<typeof replaceReportSection>): string {
  if (!result.ok) throw new Error(result.error.code)
  return result.value
}

describe("replaceReportSection", () => {
  it("replaces the body of one week only", () => {
    const content = reportWith(WEEK_9, WEEK_10)

    const result = replaceReportSection(
      content,
      { heading: "Semaine 10 : 08 au 12/03", content: "- Remplacée" },
      MARCH,
    )

    const next = valueOf(result)
    expect(next).toContain(WEEK_9)
    expect(next).toContain("## Semaine 10 : 08 au 12/03\n\n- Remplacée\n")
    expect(next).not.toContain("- Dixième")
  })

  it("inserts a missing week in order", () => {
    const content = reportWith(WEEK_9, WEEK_11)

    const result = replaceReportSection(
      content,
      { heading: "Semaine 10", content: "- Insérée" },
      MARCH,
    )

    const headings = valueOf(result).match(/^## .*$/gm)
    expect(headings).toEqual([
      "## Semaine 9 : 01 au 05/03",
      "## Semaine 10 : 08 au 12/03",
      "## Semaine 11 : 15 au 19/03",
    ])
  })

  it("replaces a top level section", () => {
    const content = reportWith(WEEK_9)

    const result = replaceReportSection(
      content,
      { heading: "📈 Avancement", content: "Nouveau texte." },
      MARCH,
    )

    const next = valueOf(result)
    expect(next).toContain(`${PROGRESS}\n\nNouveau texte.\n\n${POINTS}`)
    expect(next).not.toContain("Avancé.")
    expect(next).toContain(WEEK_9)
  })

  it("finds a top level section without its leading emoji", () => {
    const content = reportWith(WEEK_9)

    const result = replaceReportSection(
      content,
      { heading: "Avancement", content: "Texte sans emoji." },
      MARCH,
    )

    expect(valueOf(result)).toContain(`${PROGRESS}\n\nTexte sans emoji.\n\n${POINTS}`)
  })

  it("refuses an unknown top level section", () => {
    const result = replaceReportSection(
      reportWith(WEEK_9),
      { heading: "Inconnue", content: "x" },
      MARCH,
    )

    expect(result).toEqual({ ok: false, error: { code: "section_not_found" } })
  })

  it("refuses a week outside the month", () => {
    const result = replaceReportSection(
      reportWith(WEEK_9),
      { heading: "Semaine 20", content: "x" },
      MARCH,
    )

    expect(result).toEqual({ ok: false, error: { code: "week_not_in_month" } })
  })

  it("starts from the template when the content is empty", () => {
    const result = replaceReportSection(
      null,
      { heading: "📈 Avancement", content: "Texte." },
      MARCH,
    )

    const next = valueOf(result)
    expect(next).toContain(`${PROGRESS}\n\nTexte.\n`)
    expect(next).toContain("# 🗓️ Présence")
  })
})
