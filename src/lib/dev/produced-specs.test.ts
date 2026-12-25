import { describe, expect, it } from "vitest"

import type { ProducedSpecOut } from "@/generated/agent-os/types.gen"
import { devProjectIdSchema } from "@/lib/ids"
import { producedSpecOut } from "@/testing/agent-os-fixtures"

import {
  cardOf,
  producedSpecOf,
  specLinkOf,
  specsWithoutCard,
  type ProducedSpec,
} from "./produced-specs"

const PROJECT_ID = devProjectIdSchema.parse("project-1")
const REPO = "acme/agent-veille"
const SPEC_PATH = "docs/superpowers/specs/alertes/01-schema-design.md"
const PLAN_PATH = "docs/superpowers/plans/alertes/01-schema.md"
const GOAL = "Enregistrer les alertes à envoyer."

const produced = (slug = "schema"): ProducedSpecOut =>
  producedSpecOut("01", slug, { title: "Schéma des alertes", goal: GOAL, plan_path: PLAN_PATH })

const spec = (overrides: Partial<ProducedSpec> = {}): ProducedSpec => ({
  subproject: "alertes/01-schema",
  slug: "schema",
  title: "Schéma des alertes",
  goal: GOAL,
  dependsOn: [],
  specPath: SPEC_PATH,
  planPath: PLAN_PATH,
  ...overrides,
})

describe("producedSpecOf", () => {
  it("builds the reference of a card from what agent-os returns", () => {
    const result = producedSpecOf(produced())

    expect(result).toEqual(spec())
  })

  it("drops a spec whose reference does not follow the card format", () => {
    const result = producedSpecOf(produced("e--mail"))

    expect(result).toBeNull()
  })
})

describe("cardOf", () => {
  it("writes the goal then the dependencies in the notes", () => {
    const result = cardOf(
      spec({ subproject: "alertes/03-envoi", dependsOn: ["01", "02"] }),
      PROJECT_ID,
    )

    expect(result).toEqual({
      projectId: PROJECT_ID,
      title: "Schéma des alertes",
      type: "FEATURE",
      priority: "MOYENNE",
      status: "BACKLOG",
      subproject: "alertes/03-envoi",
      sentryIssue: null,
      notes: `${GOAL}\n\nDépend de : 01, 02`,
    })
  })

  it("leaves the dependencies out when there are none", () => {
    const result = cardOf(spec(), PROJECT_ID)

    expect(result.notes).toBe(GOAL)
  })

  it.each([
    { read: "the dependencies alone", dependsOn: ["01"], notes: "Dépend de : 01" },
    { read: "no notes", dependsOn: [], notes: null },
  ])("writes $read without goal", ({ dependsOn, notes }) => {
    const result = cardOf(spec({ goal: null, dependsOn }), PROJECT_ID)

    expect(result.notes).toBe(notes)
  })

  it.each([null, "", "  "])("falls back to the slug without title: %j", (title) => {
    const result = cardOf(spec({ title }), PROJECT_ID)

    expect(result.title).toBe("schema")
  })

  it.each([
    { title: "a".repeat(201), kept: "a".repeat(200) },
    // Un emoji à cheval sur la borne part entier.
    { title: `${"a".repeat(199)}\u{1F514}`, kept: "a".repeat(199) },
  ])("cuts a title over 200 characters", ({ title, kept }) => {
    const result = cardOf(spec({ title }), PROJECT_ID)

    expect(result.title).toBe(kept)
  })
})

describe("specsWithoutCard", () => {
  it("drops the specs that already have a card", () => {
    const screen = spec({ subproject: "alertes/02-ecran", slug: "ecran" })

    const result = specsWithoutCard([spec(), screen], new Set(["alertes/01-schema"]))

    expect(result).toEqual([screen])
  })
})

describe("specLinkOf", () => {
  const url = "https://github.com/acme/agent-veille/pull/191"
  const onDevelop = `https://github.com/${REPO}/blob/develop/${SPEC_PATH}`
  const pullRequest = (state: "OPEN" | "MERGED" | "CLOSED") => ({ repo: REPO, url, state })

  it.each([
    { case: "merged", given: pullRequest("MERGED"), link: onDevelop },
    { case: "open", given: pullRequest("OPEN"), link: url },
    { case: "closed", given: pullRequest("CLOSED"), link: url },
    { case: "missing", given: null, link: onDevelop },
  ])(
    "links to the file on develop once merged, to the pull request before, closed included: $case",
    ({ given, link }) => {
      const result = specLinkOf(SPEC_PATH, REPO, given)

      expect(result).toBe(link)
    },
  )

  it.each([
    { case: "keeps the repository of the pull request on a moved project", repo: "acme/alertes" },
    { case: "keeps it once the project has no repository left", repo: null },
  ])("$case", ({ repo }) => {
    const result = specLinkOf(SPEC_PATH, repo, pullRequest("MERGED"))

    expect(result).toBe(onDevelop)
  })

  it("gives no link without any repository", () => {
    const result = specLinkOf(SPEC_PATH, null, null)

    expect(result).toBeNull()
  })
})
