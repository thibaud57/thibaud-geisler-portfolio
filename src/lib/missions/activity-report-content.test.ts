import { describe, expect, it } from "vitest"

import { isoDayToDate } from "@/lib/date-time"
import { workstreamIdSchema } from "@/lib/ids"
import type { WorkstreamPeriodItems } from "@/lib/missions/workstreams"

import {
  depositedToolRows,
  insertWeekSection,
  monthWorkWeeks,
  prefillActivityReportContent,
  reportRowsOf,
  reportToolRows,
  weekHeading,
} from "./activity-report-content"

const PERFORMED = "# 📅 Prestations réalisées"
const POINTS = "# 🙋 Points & besoins"

const MARCH = isoDayToDate("2027-03-01")

const WEEK_9 = "## Semaine 9 : 01 au 05/03\n\n- Texte écrit à la main\n\n"
const WEEK_10 = "## Semaine 10 : 08 au 12/03\n\n- Dixième\n\n"
const WEEK_11 = "## Semaine 11 : 15 au 19/03\n\n- Onzième\n\n"

function reportWith(...weeks: string[]): string {
  return `# 🗓️ Présence\n\nRécap : \n\n${PERFORMED}\n\n${weeks.join("")}# 📈 Avancement\n\n${POINTS}\n`
}

function workWeek(isoWeek: number, month: string) {
  const week = monthWorkWeeks(isoDayToDate(month)).find(
    (candidate) => candidate.isoWeek === isoWeek,
  )
  if (!week) throw new Error(`No week ${isoWeek} in ${month}`)
  return week
}

function weekHeadings(content: string): string[] {
  return content.match(/^## .*$/gm) ?? []
}

function workstream(overrides: Partial<WorkstreamPeriodItems> = {}): WorkstreamPeriodItems {
  return {
    workstreamId: workstreamIdSchema.parse("workstream-search"),
    title: "Refonte du moteur de recherche",
    notes: [],
    deliverables: [],
    openPoints: [],
    ...overrides,
  }
}

describe("monthWorkWeeks", () => {
  it("lists the work weeks of March 2027", () => {
    const weeks = monthWorkWeeks(MARCH)

    expect(weeks.map((week) => week.isoWeek)).toEqual([9, 10, 11, 12, 13])
    expect(weeks.map(weekHeading).at(0)).toBe("Semaine 9 : 01 au 05/03")
    expect(weeks.map(weekHeading).at(-1)).toBe("Semaine 13 : 29 au 31/03")
  })

  it("keeps only the days of the month in a week across two months", () => {
    const weeks = monthWorkWeeks(isoDayToDate("2027-04-01"))

    expect(weeks.map(weekHeading).at(0)).toBe("Semaine 13 : 01 au 02/04")
  })

  it("skips a week without work day in the month", () => {
    const weeks = monthWorkWeeks(isoDayToDate("2027-05-01"))

    expect(weeks.map((week) => week.isoWeek).at(0)).toBe(18)
    expect(weeks.map(weekHeading).at(0)).toBe("Semaine 18 : 03 au 07/05")
  })
})

describe("insertWeekSection", () => {
  it("inserts a week section in chronological order", () => {
    const content = reportWith(WEEK_9, WEEK_11)

    const between = insertWeekSection(content, workWeek(10, "2027-03-01"), "- Dixième")
    const after = insertWeekSection(
      reportWith(WEEK_9, WEEK_10),
      workWeek(11, "2027-03-01"),
      "- Onzième",
    )
    const before = insertWeekSection(
      reportWith(WEEK_10, WEEK_11),
      workWeek(9, "2027-03-01"),
      "- Texte écrit à la main",
    )

    expect(between).toBe(reportWith(WEEK_9, WEEK_10, WEEK_11))
    expect(after).toBe(reportWith(WEEK_9, WEEK_10, WEEK_11))
    expect(before).toBe(reportWith(WEEK_9, WEEK_10, WEEK_11))
  })

  it("replaces the section of the same week", () => {
    const content = reportWith(WEEK_9, "## Semaine 10 : 08 au 12/03\n\nancien\n\n", WEEK_11)

    const result = insertWeekSection(content, workWeek(10, "2027-03-01"), "- Dixième")

    expect(result).toBe(reportWith(WEEK_9, WEEK_10, WEEK_11))
  })

  it("adds the performed section when it is missing", () => {
    const result = insertWeekSection(
      "# 🗓️ Présence\n\nRécap : \n",
      workWeek(9, "2027-03-01"),
      "- Premier",
    )

    expect(result).toBe(
      `# 🗓️ Présence\n\nRécap : \n\n${PERFORMED}\n\n## Semaine 9 : 01 au 05/03\n\n- Premier\n`,
    )
  })

  it("keeps the week order across a year boundary", () => {
    const content = insertWeekSection(
      reportWith(),
      workWeek(53, "2027-01-01"),
      "- Dernière semaine de l'année",
    )

    const result = insertWeekSection(content, workWeek(1, "2027-01-01"), "- Première semaine")

    expect(weekHeadings(result)).toEqual([
      "## Semaine 53 : 01 au 01/01",
      "## Semaine 1 : 04 au 08/01",
    ])
  })
})

describe("prefillActivityReportContent", () => {
  it("starts from the template and adds the past weeks in order", () => {
    const result = prefillActivityReportContent(null, {
      month: MARCH,
      today: isoDayToDate("2027-03-17"),
      workstreams: [],
    })

    expect(weekHeadings(result)).toEqual([
      "## Semaine 9 : 01 au 05/03",
      "## Semaine 10 : 08 au 12/03",
      "## Semaine 11 : 15 au 19/03",
    ])
    expect(result.indexOf(PERFORMED)).toBeLessThan(result.indexOf("## Semaine 9"))
    expect(result.indexOf("## Semaine 11")).toBeLessThan(result.indexOf("# 📈 Avancement"))
    expect(result.startsWith("# 🗓️ Présence\n\nRécap : \n\n")).toBe(true)
    expect(result.endsWith(`# 📈 Avancement\n\n${POINTS}\n`)).toBe(true)
  })

  it("leaves a written week untouched and inserts the missing ones in place", () => {
    const content = reportWith(WEEK_9, WEEK_11)

    const result = prefillActivityReportContent(content, {
      month: MARCH,
      today: isoDayToDate("2027-03-24"),
      workstreams: [],
    })

    expect(weekHeadings(result)).toEqual([
      "## Semaine 9 : 01 au 05/03",
      "## Semaine 10 : 08 au 12/03",
      "## Semaine 11 : 15 au 19/03",
      "## Semaine 12 : 22 au 26/03",
    ])
    expect(result).toContain(WEEK_9)
    expect(result).toContain(WEEK_11)
  })

  it("prefixes notes and deliverables with their workstream", () => {
    const search = workstream({
      notes: [{ date: isoDayToDate("2027-03-03"), text: "Index déployé en préproduction" }],
      deliverables: [
        {
          label: "Rapport de charge",
          status: "FAIT",
          statusChangedOn: isoDayToDate("2027-03-10"),
        },
        {
          label: "Tableau de bord",
          status: "EN_COURS",
          statusChangedOn: isoDayToDate("2027-03-11"),
        },
      ],
    })

    const result = prefillActivityReportContent(null, {
      month: MARCH,
      today: isoDayToDate("2027-03-17"),
      workstreams: [search],
    })

    expect(result).toContain("- Refonte du moteur de recherche : Index déployé en préproduction")
    expect(result).toContain("- Refonte du moteur de recherche : Rapport de charge (livré)")
    expect(result).toContain("- Refonte du moteur de recherche : Tableau de bord (en cours)")
  })

  it("places weekend items in their week, within the month", () => {
    const search = workstream({
      notes: [
        { date: isoDayToDate("2027-03-06"), text: "Note du samedi" },
        { date: isoDayToDate("2027-04-03"), text: "Note du mois suivant" },
      ],
      deliverables: [
        {
          label: "Livrable du dimanche",
          status: "FAIT",
          statusChangedOn: isoDayToDate("2027-03-14"),
        },
      ],
    })

    const result = prefillActivityReportContent(null, {
      month: MARCH,
      today: isoDayToDate("2027-03-31"),
      workstreams: [search],
    })

    const [week9, week10] = result.split("## Semaine 10 : 08 au 12/03")
    expect(week9).toContain("Note du samedi")
    expect(week10).toContain("Livrable du dimanche (livré)")
    expect(result).not.toContain("Note du mois suivant")
  })

  it("adds an open point once even when run twice", () => {
    const input = {
      month: MARCH,
      today: isoDayToDate("2027-03-24"),
      workstreams: [
        workstream({
          openPoints: [
            {
              text: "Valider le périmètre",
              openedOn: isoDayToDate("2027-03-17"),
              resolvedOn: null,
            },
          ],
        }),
      ],
    }

    const once = prefillActivityReportContent(null, input)
    const twice = prefillActivityReportContent(once, input)

    expect(twice).toBe(once)
    expect(once.split("- Valider le périmètre")).toHaveLength(2)
    expect(once.indexOf("- Valider le périmètre")).toBeGreaterThan(once.indexOf(POINTS))
  })

  it("recognizes the sections and points as rewritten by the admin editor", () => {
    const point = {
      text: "Accès & droits de la recette",
      openedOn: isoDayToDate("2027-03-02"),
      resolvedOn: null,
    }
    const edited = `${reportWith(WEEK_9)}- Accès &amp; droits de la recette\n`.replace(
      "Points & besoins",
      "Points &amp; besoins",
    )

    const content = prefillActivityReportContent(edited, {
      month: MARCH,
      today: isoDayToDate("2027-03-03"),
      workstreams: [workstream({ openPoints: [point] })],
    })

    expect(content.match(/^# 🙋/gm)).toHaveLength(1)
    expect(content.match(/Accès/g)).toHaveLength(1)
  })

  it("writes the inserted text the way the admin editor stores it", () => {
    const note = { date: isoDayToDate("2027-03-02"), text: "Index <v2> & cache_local" }

    const content = prefillActivityReportContent(null, {
      month: MARCH,
      today: isoDayToDate("2027-03-03"),
      workstreams: [workstream({ notes: [note] })],
    })

    expect(content).toContain(
      "- Refonte du moteur de recherche : Index &lt;v2&gt; &amp; cache\\_local",
    )
  })

  it("writes a multi-line point on one line and does not add it again", () => {
    const input = {
      month: MARCH,
      today: isoDayToDate("2027-03-24"),
      workstreams: [
        workstream({
          openPoints: [
            {
              text: "Valider le périmètre\navec le client",
              openedOn: isoDayToDate("2027-03-17"),
              resolvedOn: null,
            },
          ],
        }),
      ],
    }

    const once = prefillActivityReportContent(null, input)
    const twice = prefillActivityReportContent(once, input)

    expect(once).toContain("- Valider le périmètre avec le client\n")
    expect(twice).toBe(once)
  })

  it("keeps a multi-line note from creating sections", () => {
    const search = workstream({
      notes: [{ date: isoDayToDate("2027-03-03"), text: "Point fait\n# Titre\n## Semaine 40" }],
    })

    const result = prefillActivityReportContent(null, {
      month: MARCH,
      today: isoDayToDate("2027-03-10"),
      workstreams: [search],
    })

    expect(result.match(/^# /gm)).toHaveLength(4)
    expect(weekHeadings(result)).toEqual([
      "## Semaine 9 : 01 au 05/03",
      "## Semaine 10 : 08 au 12/03",
    ])
    expect(result).toContain("- Refonte du moteur de recherche : Point fait # Titre ## Semaine 40")
  })

  it("keeps a note of a weekend that opens the month in the first week", () => {
    const search = workstream({
      notes: [{ date: isoDayToDate("2026-02-01"), text: "Note du dimanche 1er" }],
    })

    const result = prefillActivityReportContent(null, {
      month: isoDayToDate("2026-02-01"),
      today: isoDayToDate("2026-02-20"),
      workstreams: [search],
    })

    const [, week6] = result.split("## Semaine 6 : 02 au 06/02")
    expect(week6).toContain("Note du dimanche 1er")
  })

  it("keeps the points open at the end of the month", () => {
    const openPoints = [
      { text: "Ouvert en juin", openedOn: isoDayToDate("2027-06-02"), resolvedOn: null },
      {
        text: "Résolu en mai",
        openedOn: isoDayToDate("2027-02-10"),
        resolvedOn: isoDayToDate("2027-05-04"),
      },
      {
        text: "Résolu en mars",
        openedOn: isoDayToDate("2027-03-02"),
        resolvedOn: isoDayToDate("2027-03-20"),
      },
    ]
    const workstreams = [workstream({ openPoints })]

    const march = prefillActivityReportContent(null, {
      month: MARCH,
      today: isoDayToDate("2027-07-01"),
      workstreams,
    })
    const april = prefillActivityReportContent(null, {
      month: isoDayToDate("2027-04-01"),
      today: isoDayToDate("2027-07-01"),
      workstreams,
    })

    expect(march).not.toContain("Ouvert en juin")
    expect(march).toContain("- Résolu en mai")
    expect(march).not.toContain("Résolu en mars")
    expect(april).not.toContain("Résolu en mars")
    expect(april).toContain("- Résolu en mai")
  })

  it("uses today as the bound for the month in progress", () => {
    const workstreams = [
      workstream({
        openPoints: [
          {
            text: "Résolu avant aujourd'hui",
            openedOn: isoDayToDate("2027-03-02"),
            resolvedOn: isoDayToDate("2027-03-10"),
          },
          {
            text: "Résolu après aujourd'hui",
            openedOn: isoDayToDate("2027-03-02"),
            resolvedOn: isoDayToDate("2027-03-20"),
          },
          {
            text: "Ouvert après aujourd'hui",
            openedOn: isoDayToDate("2027-03-18"),
            resolvedOn: null,
          },
        ],
      }),
    ]

    const result = prefillActivityReportContent(null, {
      month: MARCH,
      today: isoDayToDate("2027-03-17"),
      workstreams,
    })

    expect(result).toContain("- Résolu après aujourd'hui")
    expect(result).not.toContain("Résolu avant aujourd'hui")
    expect(result).not.toContain("Ouvert après aujourd'hui")
  })
})

describe("reportToolRows", () => {
  const timesheet = {
    id: "tool-timesheet",
    name: "Timesheet",
    kind: "TEMPS",
    companyName: "Acme",
  } as const
  const presence = {
    id: "tool-presence",
    name: "Présence",
    kind: "PRESENCE",
    companyName: "Acme",
  } as const
  const document = {
    id: "document-1",
    toolId: "tool-timesheet",
    toolName: "Timesheet",
    fileKey: "key-1",
    fileName: "timesheet.png",
    size: 1200,
  }

  it("flags missing tools on an unsent report only", () => {
    const input = { expectedTools: [timesheet, presence], documents: [document] }

    const draft = reportToolRows({ ...input, sent: false })
    const sent = reportToolRows({ ...input, sent: true })

    expect(draft).toEqual([
      {
        kind: "deposited",
        label: "Timesheet",
        documentId: "document-1",
        toolId: "tool-timesheet",
        toolKind: "TEMPS",
        fileKey: "key-1",
        fileName: "timesheet.png",
        size: 1200,
      },
      { kind: "missing", label: "Présence", toolId: "tool-presence", toolKind: "PRESENCE" },
    ])
    expect(sent.map((row) => row.kind)).toEqual(["deposited"])
  })

  it("keeps the documents of a removed tool under their tool name", () => {
    const removed = { ...document, id: "document-2", toolId: null, toolName: "Ancien outil" }

    const rows = reportToolRows({ expectedTools: [], documents: [removed], sent: false })

    expect(rows).toEqual([
      expect.objectContaining({
        kind: "deposited",
        label: "Ancien outil",
        documentId: "document-2",
        toolId: null,
        toolKind: null,
      }),
    ])
  })

  it("suffixes homonymous tools with their company", () => {
    const globex = {
      id: "tool-globex",
      name: "Timesheet",
      kind: "TEMPS",
      companyName: "Globex",
    } as const

    const rows = reportToolRows({ expectedTools: [timesheet, globex], documents: [], sent: false })

    expect(rows.map((row) => row.label)).toEqual(["Timesheet · Acme", "Timesheet · Globex"])
  })
})

describe("depositedToolRows", () => {
  const timesheet = {
    id: "tool-timesheet",
    name: "Timesheet",
    kind: "TEMPS",
    companyName: "Acme",
  } as const
  const document = {
    id: "document-1",
    toolId: "tool-timesheet",
    toolName: "Timesheet",
    fileKey: "key-1",
    fileName: "timesheet.png",
    size: 1200,
  }

  it("pairs each deposited row with its own document, removed tools last", () => {
    const removed = { ...document, id: "document-2", toolId: null, toolName: "Ancien outil" }

    const rows = depositedToolRows([timesheet], [removed, document])

    expect(rows.map(({ row, document: source }) => [row.label, source.id])).toEqual([
      ["Timesheet", "document-1"],
      ["Ancien outil", "document-2"],
    ])
  })
})

describe("reportRowsOf", () => {
  it("flags missing tools while the report is a draft only", () => {
    const report = {
      expectedTools: [
        { id: "tool-presence", name: "Présence", kind: "PRESENCE", companyName: "Acme" } as const,
      ],
      documents: [],
    }

    const draft = reportRowsOf({ ...report, sentAt: null })
    const sent = reportRowsOf({ ...report, sentAt: isoDayToDate("2027-04-02") })

    expect(draft.map((row) => row.kind)).toEqual(["missing"])
    expect(sent).toEqual([])
  })
})
