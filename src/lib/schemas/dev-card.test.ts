import { describe, expect, it } from "vitest"

import { devCardInputSchema } from "./dev-card"

const devCard = (overrides: Record<string, unknown> = {}) => ({
  projectId: "project-1",
  title: "Notifier les alertes",
  type: "FEATURE",
  priority: "HAUTE",
  status: "BACKLOG",
  subproject: "alertes/01-schema",
  sentryIssue: "",
  notes: "",
  ...overrides,
})

const refusedPaths = (overrides: Record<string, unknown>) =>
  devCardInputSchema.safeParse(devCard(overrides)).error?.issues.map((issue) => issue.path)

describe("devCardInputSchema", () => {
  it.each([
    "alertes",
    "alertes/schema",
    "Alertes/01-schema",
    "docs/superpowers/plans/alertes/01-schema.md",
  ])("refuses the sub-project %s", (subproject) => {
    expect(refusedPaths({ subproject })).toEqual([["subproject"]])
  })

  const longNotes = "Constat détaillé. ".repeat(20).trim()

  it.each([
    {
      said: "accepts a Sentry short id",
      field: "sentryIssue",
      typed: "ACME-WEB-16",
      read: "ACME-WEB-16",
    },
    {
      said: "brings a title back to one line",
      field: "title",
      typed: " Notifier\r\n\tles alertes ",
      read: "Notifier les alertes",
    },
    {
      said: "accepts notes longer than 200 characters",
      field: "notes",
      typed: longNotes,
      read: longNotes,
    },
    {
      said: "brings the submitted line breaks of the notes back to LF",
      field: "notes",
      typed: "Constat\r\nReproduction",
      read: "Constat\nReproduction",
    },
  ] as const)("$said", ({ field, typed, read }) => {
    const result = devCardInputSchema.parse(devCard({ [field]: typed }))

    expect(result[field]).toBe(read)
  })

  it.each(["acme-web-16", "https://acme.sentry.io/issues/16", `ACME-${"1".repeat(60)}`])(
    "refuses the Sentry issue %s",
    (sentryIssue) => {
      expect(refusedPaths({ sentryIssue })).toEqual([["sentryIssue"]])
    },
  )

  it("turns empty references into null", () => {
    const result = devCardInputSchema.parse(
      devCard({ subproject: " ", sentryIssue: "", notes: "" }),
    )

    expect(result).toMatchObject({ subproject: null, sentryIssue: null, notes: null })
  })

  it("asks for a project when none is chosen", () => {
    const result = devCardInputSchema.safeParse(devCard({ projectId: "" }))

    expect(result.error?.issues.map((issue) => issue.message)).toEqual(["Choisissez un projet"])
  })
})
