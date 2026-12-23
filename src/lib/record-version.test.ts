import { describe, expect, it } from "vitest"

import { ENGAGEMENT_DETAILS_TEMPLATE } from "@/lib/crm/details-templates"

import {
  companyVersion,
  contactVersion,
  journalVersion,
  leadVersion,
  NO_JOURNAL_VERSION,
  projectVersion,
  recordVersion,
  withVersion,
} from "./record-version"

const EARLY = new Date("2026-01-01T10:00:00.000Z")
const MIDDLE = new Date("2026-01-02T10:00:00.000Z")
const LATE = new Date("2026-01-03T10:00:00.123Z")

describe("recordVersion", () => {
  it("returns the most recent timestamp as an ISO instant, ignoring absent ones", () => {
    const version = recordVersion([MIDDLE, null, LATE, undefined, EARLY])

    expect(version).toBe("2026-01-03T10:00:00.123Z")
  })
})

describe("companyVersion", () => {
  it.each([
    ["the company", { updatedAt: LATE, legalEntity: { updatedAt: EARLY, address: null } }],
    [
      "the legal entity",
      { updatedAt: EARLY, legalEntity: { updatedAt: LATE, address: { updatedAt: MIDDLE } } },
    ],
    [
      "the headquarters",
      { updatedAt: EARLY, legalEntity: { updatedAt: MIDDLE, address: { updatedAt: LATE } } },
    ],
  ])("moves with %s", (_part, company) => {
    const version = companyVersion(company)

    expect(version).toBe(LATE.toISOString())
  })

  it("is the company timestamp when it has no legal entity", () => {
    const version = companyVersion({ updatedAt: MIDDLE, legalEntity: null })

    expect(version).toBe(MIDDLE.toISOString())
  })
})

describe("journalVersion", () => {
  const journalOf = (overrides: Partial<Parameters<typeof journalVersion>[0]> = {}) => ({
    updatedAt: LATE,
    exitRole: null,
    endMonth: null,
    details: ENGAGEMENT_DETAILS_TEMPLATE,
    ...overrides,
  })

  it.each([
    ["absent", null],
    ["left on its template", journalOf()],
    ["emptied", journalOf({ details: null })],
  ])("is the same fixed version for a journal %s", (_state, journal) => {
    const version = journalVersion(journal)

    expect(version).toBe(NO_JOURNAL_VERSION)
  })

  it.each([
    ["exit role", journalOf({ exitRole: "Lead" })],
    ["end month", journalOf({ endMonth: EARLY })],
    ["details", journalOf({ details: "# 💬 Ressenti\n\nÉquipe soudée\n" })],
  ])("is the journal timestamp once its %s is written", (_field, journal) => {
    const version = journalVersion(journal)

    expect(version).toBe(LATE.toISOString())
  })
})

describe("leadVersion", () => {
  it.each([
    ["the person", { updatedAt: EARLY, person: { updatedAt: LATE } }],
    ["the lead", { updatedAt: LATE, person: { updatedAt: EARLY } }],
  ])("moves with %s", (_part, lead) => {
    const version = leadVersion(lead)

    expect(version).toBe(LATE.toISOString())
  })
})

describe("contactVersion", () => {
  it.each([
    ["the person", { updatedAt: EARLY, person: { updatedAt: LATE } }],
    ["the contact", { updatedAt: LATE, person: { updatedAt: EARLY } }],
  ])("moves with %s", (_part, contact) => {
    const version = contactVersion(contact)

    expect(version).toBe(LATE.toISOString())
  })
})

describe("projectVersion", () => {
  it.each([
    ["the project", { updatedAt: LATE, clientMeta: { updatedAt: EARLY } }],
    ["the client meta", { updatedAt: EARLY, clientMeta: { updatedAt: LATE } }],
  ])("moves with %s", (_part, project) => {
    const version = projectVersion(project)

    expect(version).toBe(LATE.toISOString())
  })

  it("is the project timestamp when it has no client meta", () => {
    const version = projectVersion({ updatedAt: MIDDLE, clientMeta: null })

    expect(version).toBe(MIDDLE.toISOString())
  })
})

describe("withVersion", () => {
  it("adds the row version and keeps its fields", () => {
    const row = { id: "a", updatedAt: LATE }

    const versioned = withVersion(row)

    expect(versioned).toEqual({ ...row, version: LATE.toISOString() })
  })
})
