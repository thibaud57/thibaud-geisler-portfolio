import { describe, expect, it } from "vitest"

import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"
import {
  compareEngagements,
  engagementPeriod,
  engagementPeriodLines,
  engagementRoleLines,
  engagementSubject,
  formatEngagementPeriod,
  isEngagementOngoing,
  journalState,
  type EngagementPeriod,
} from "@/lib/crm/engagements"

const day = (iso: string) => new Date(iso)

const freelance = {
  status: "ACCEPTEE",
  contract: "FREELANCE",
  startMonth: null,
  durationMonths: null,
  endMonth: null,
  phases: [],
} as const

const cdi = { ...freelance, contract: "CDI" } as const

describe("engagementPeriod", () => {
  it("spans a freelance mission from its first phase start to its last phase end", () => {
    const phases = [
      { startDate: day("2027-04-01"), endDate: day("2027-06-30") },
      { startDate: day("2027-01-04"), endDate: day("2027-03-31") },
    ]

    const period = engagementPeriod({ ...freelance, phases })

    expect(period).toEqual({ start: day("2027-01-04"), end: day("2027-06-30") })
  })

  it("follows startMonth and durationMonths for a freelance mission without phase", () => {
    const bounded = engagementPeriod({
      ...freelance,
      startMonth: day("2027-01-01"),
      durationMonths: 3,
    })
    const unbounded = engagementPeriod({ ...freelance, startMonth: day("2027-01-01") })

    expect(bounded).toEqual({ start: day("2027-01-01"), end: day("2027-03-31") })
    expect(unbounded).toEqual({ start: day("2027-01-01"), end: null })
  })

  it("spans a CDI from startMonth to the last day of endMonth", () => {
    const period = engagementPeriod({
      ...cdi,
      startMonth: day("2020-02-01"),
      endMonth: day("2024-02-01"),
    })

    expect(period).toEqual({ start: day("2020-02-01"), end: day("2024-02-29") })
  })

  it("ignores endMonth on a freelance contract", () => {
    const period = engagementPeriod({
      ...freelance,
      startMonth: day("2027-01-01"),
      endMonth: day("2027-02-01"),
    })

    expect(period).toEqual({ start: day("2027-01-01"), end: null })
  })
})

describe("isEngagementOngoing", () => {
  const today = day("2027-05-15")

  it.each([
    ["a CDI has no end", { startMonth: day("2020-02-01") }, true],
    ["it starts next month", { startMonth: day("2027-06-01") }, false],
    ["its end has passed", { startMonth: day("2020-02-01"), endMonth: day("2027-04-01") }, false],
  ] as const)("tells whether an engagement is ongoing when %s", (_label, months, expected) => {
    const period = engagementPeriod({ ...cdi, ...months })

    expect(isEngagementOngoing(period, today)).toBe(expected)
  })
})

describe("compareEngagements", () => {
  it("sorts by start, latest first, engagements without start last", () => {
    const row = (start: string | null): { period: EngagementPeriod } => ({
      period: { start: start === null ? null : day(start), end: null },
    })
    const rows = [row(null), row("2020-02-01"), row("2027-01-01"), row("2023-09-01")]

    const sorted = rows.toSorted(compareEngagements)

    expect(sorted.map(({ period }) => period.start?.toISOString().slice(0, 10) ?? null)).toEqual([
      "2027-01-01",
      "2023-09-01",
      "2020-02-01",
      null,
    ])
  })
})

describe("journalState", () => {
  const withRessenti = (text: string) =>
    ENGAGEMENT_DETAILS_TEMPLATE.replace("# 💬 Ressenti\n", `# 💬 Ressenti\n\n${text}\n`)

  it.each([
    ["null", null],
    ["empty", ""],
    ["template only", ENGAGEMENT_DETAILS_TEMPLATE],
    ["emptied sections", "# 👥 Rôle et équipe\n\n  \n\n# 💬 Ressenti\n\n"],
    ["blank text before the first heading", "  \n\n# 💬 Ressenti\n"],
  ])("marks a journal to write when %s", (_label, details) => {
    const state = journalState(details)

    expect(state).toBe("to_write")
  })

  it.each([
    ["a section has text", withRessenti("Équipe soudée.")],
    ["text precedes the first heading", `Intro libre\n\n${ENGAGEMENT_DETAILS_TEMPLATE}`],
    ["the bilan has no heading", "Un bilan sans titre."],
  ])("marks a journal written as soon as %s", (_label, details) => {
    const state = journalState(details)

    expect(state).toBe("written")
  })
})

describe("formatEngagementPeriod", () => {
  it("writes a bounded period as short months", () => {
    const period = { start: day("2022-04-01"), end: day("2025-10-31") }

    expect(formatEngagementPeriod(period, false)).toBe("avr. 2022 → oct. 2025")
  })

  it("marks an open period as ongoing only while it runs", () => {
    const period = { start: day("2022-04-01"), end: null }

    expect(formatEngagementPeriod(period, true)).toBe("avr. 2022 → en cours")
    expect(formatEngagementPeriod(period, false)).toBe("avr. 2022")
  })

  it("says the period is unknown without a start", () => {
    expect(formatEngagementPeriod({ start: null, end: null }, false)).toBe("Non renseignée")
  })
})

describe("engagementSubject", () => {
  it("names the engagement by its company, else by the opportunity title", () => {
    expect(engagementSubject({ company: { name: "Acme" }, title: "Refonte" })).toBe("Acme")
    expect(engagementSubject({ company: null, title: "Refonte" })).toBe("Refonte")
  })
})

describe("engagementPeriodLines", () => {
  it.each([
    [
      "with its duration underneath",
      { start: day("2022-04-01"), end: day("2025-10-31") },
      { primary: "avr. 2022 → oct. 2025", secondary: "3 ans 7 mois" },
    ],
    [
      "without a duration when it has no start",
      { start: null, end: null },
      { primary: "Non renseignée", secondary: null },
    ],
  ])("writes the period %s", (_label, period, expected) => {
    const lines = engagementPeriodLines(period, false, day("2026-01-15"))

    expect(lines).toEqual(expected)
  })
})

describe("engagementRoleLines", () => {
  it.each([
    [
      "puts the exit role under the entry role",
      { role: "Développeur", exitRole: "Référent front" },
      { primary: "Développeur", secondary: "→ Référent front" },
    ],
    [
      "keeps the exit role alone when the entry role is unknown",
      { role: null, exitRole: "Référent front" },
      { primary: "→ Référent front", secondary: null },
    ],
    [
      "keeps one line when the exit role only differs by case and surrounding spaces",
      { role: "Développeur", exitRole: " développeur " },
      { primary: "Développeur", secondary: null },
    ],
  ])("%s", (_label, { role, exitRole }, expected) => {
    const lines = engagementRoleLines({ role, journalFields: { exitRole } })

    expect(lines).toEqual(expected)
  })

  it("has no line when neither role is known", () => {
    expect(engagementRoleLines({ role: null, journalFields: { exitRole: null } })).toBeNull()
  })
})
