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

  it("accepts a Sentry short id", () => {
    const result = devCardInputSchema.parse(devCard({ sentryIssue: "ACME-WEB-16" }))

    expect(result.sentryIssue).toBe("ACME-WEB-16")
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

  it("brings a title back to one line", () => {
    const result = devCardInputSchema.parse(devCard({ title: " Notifier\r\n\tles alertes " }))

    expect(result.title).toBe("Notifier les alertes")
  })

  it("accepts notes longer than 200 characters", () => {
    const notes = "Constat détaillé. ".repeat(20).trim()

    const result = devCardInputSchema.parse(devCard({ notes }))

    expect(result.notes).toBe(notes)
  })

  it("asks for a project when none is chosen", () => {
    const result = devCardInputSchema.safeParse(devCard({ projectId: "" }))

    expect(result.error?.issues.map((issue) => issue.message)).toEqual(["Choisissez un projet"])
  })

  it("brings the submitted line breaks of the notes back to LF", () => {
    const result = devCardInputSchema.parse(devCard({ notes: "Constat\r\nReproduction" }))

    expect(result.notes).toBe("Constat\nReproduction")
  })
})
